"""
Isolated DSPy execution process.

WHY THIS IS A SEPARATE PROCESS
-------------------------------
DSPy is a real, actively-versioned research framework with its own dependency
tree (litellm, optuna's cousins, etc.) that this project does not want the
main Django/DRF/SQLAlchemy API process to depend on directly — exactly the
same reasoning `crewai_runner/runner.py` documents for CrewAI, which also
ships no self-hostable server product to call over HTTP. So DSPy lives in its
own virtualenv (`.venv-dspy`) and is invoked as a subprocess: a JSON spec on
stdin, a JSON result on stdout.

Contract
--------
stdin  : {"mode": "execute"|"evaluate"|"optimize", "model", "baseUrl",
          "temperature", "maxTokens", "moduleType", "signature",
          "compiledState"?, ...mode-specific fields}
stdout : mode-specific JSON result — always {"success": bool, ...} or
         {"success": false, "error": "...", "detail": "..."}.
Anything DSPy/LiteLLM prints to stderr is left there; only stdout, between the
sentinels below, carries the result.
"""

import json
import os
import sys
import time
import traceback
from typing import Any

# DSPy phones home for a version check by default; a demo box needs neither
# that nor its disk cache growing unbounded across many short-lived runs.
os.environ.setdefault("DSP_CACHEBOOL", "false")
os.environ.setdefault("DSPY_CACHEDIR", os.path.join(os.path.dirname(__file__), ".dspy_cache"))
os.environ.setdefault("LITELLM_LOG", "ERROR")

BEGIN = "<<<PRIMEAGENTIC_RESULT_BEGIN>>>"
END = "<<<PRIMEAGENTIC_RESULT_END>>>"

# Real stdout, captured before DSPy/LiteLLM can print banners into it.
_STDOUT = sys.stdout


def _emit(payload: dict) -> None:
    _STDOUT.write(BEGIN)
    json.dump(payload, _STDOUT, default=str)
    _STDOUT.write(END)
    _STDOUT.flush()


def _fail(message: str, detail: str = "") -> None:
    _emit({"success": False, "error": message, "detail": detail})
    sys.exit(0)  # a failed run is data, not a crashed process


try:
    import dspy
    import litellm

    # Ollama's OpenAI-compatible surface (routed through litellm's
    # `ollama_chat/` provider) does not support every sampling parameter
    # DSPy's optimizers pass through (e.g. COPRO's instruction proposer sends
    # `n` to request multiple candidates). Dropping unsupported params is
    # litellm's own documented fix for exactly this — never silently swaps
    # in a fake response, only omits a param the backend would otherwise
    # reject outright.
    litellm.drop_params = True
except Exception as exc:  # noqa: BLE001
    _fail(f"DSPy is not installed in the sidecar environment: {exc}")


# ---------------------------------------------------------------------------
# Signature / module construction
# ---------------------------------------------------------------------------

_TYPES: dict[str, type] = {"str": str, "int": int, "float": float, "bool": bool, "list": list, "dict": dict}


def build_signature(spec: dict) -> type:
    fields: dict[str, tuple] = {}
    for f in spec.get("inputFields") or []:
        py_type = _TYPES.get(f.get("type", "str"), str)
        fields[f["name"]] = (py_type, dspy.InputField(desc=f.get("description") or ""))
    for f in spec.get("outputFields") or []:
        py_type = _TYPES.get(f.get("type", "str"), str)
        fields[f["name"]] = (py_type, dspy.OutputField(desc=f.get("description") or ""))
    if not fields:
        raise ValueError("Signature has no input/output fields")
    instructions = spec.get("instructions") or None
    return dspy.make_signature(fields, instructions=instructions, signature_name=spec.get("name") or "DynamicSignature")


def build_module(module_type: str, signature: type):
    if module_type == "ChainOfThought":
        return dspy.ChainOfThought(signature)
    if module_type == "ReAct":
        # No custom tool registry is bridged for the DSPy pillar (unlike
        # CrewAI's tool bridge) — ReAct still reasons step-by-step and can be
        # given tools from the UI-authored signature description alone, but
        # ships with none by default so a program is safe to run unattended.
        return dspy.ReAct(signature, tools=[])
    if module_type == "ProgramOfThought":
        return dspy.ProgramOfThought(signature)
    return dspy.Predict(signature)


def configure_lm(spec: dict) -> "dspy.LM":
    model = spec.get("model") or "qwen2.5:7b"
    base_url = (spec.get("baseUrl") or "http://127.0.0.1:11434").rstrip("/")
    lm = dspy.LM(
        f"ollama_chat/{model}",
        api_base=base_url,
        api_key="",
        temperature=spec.get("temperature", 0.0),
        max_tokens=spec.get("maxTokens", 1024),
        cache=False,
    )
    dspy.configure(lm=lm)
    return lm


# ---------------------------------------------------------------------------
# Metrics
# ---------------------------------------------------------------------------


def _stringify(value: Any) -> str:
    return "" if value is None else str(value).strip()


def _first_output(example_or_pred, output_names: list[str]) -> str:
    for name in output_names:
        value = getattr(example_or_pred, name, None)
        if value is not None:
            return _stringify(value)
    return ""


def make_metric(metric_name: str, output_names: list[str]):
    def exact_match(example, pred, trace=None) -> bool:
        expected = _first_output(example, output_names).lower()
        actual = _first_output(pred, output_names).lower()
        return bool(expected) and expected == actual

    def contains(example, pred, trace=None) -> bool:
        expected = _first_output(example, output_names).lower()
        actual = _first_output(pred, output_names).lower()
        return bool(expected) and expected in actual

    def f1(example, pred, trace=None) -> float:
        expected = _first_output(example, output_names).lower().split()
        actual = _first_output(pred, output_names).lower().split()
        if not expected or not actual:
            return 0.0
        common = set(expected) & set(actual)
        if not common:
            return 0.0
        overlap = sum(min(expected.count(w), actual.count(w)) for w in common)
        precision = overlap / len(actual)
        recall = overlap / len(expected)
        return 0.0 if (precision + recall) == 0 else 2 * precision * recall / (precision + recall)

    return {"exact_match": exact_match, "contains": contains, "f1": f1}.get(metric_name, exact_match)


def to_example(row: dict, input_names: list[str]) -> "dspy.Example":
    merged = {**(row.get("inputs") or {}), **(row.get("outputs") or {})}
    return dspy.Example(**merged).with_inputs(*input_names)


# ---------------------------------------------------------------------------
# Trace extraction
# ---------------------------------------------------------------------------


def extract_trace(lm: "dspy.LM", prediction, before_len: int) -> list[dict]:
    steps: list[dict] = []
    trajectory = getattr(prediction, "trajectory", None)
    if isinstance(trajectory, dict) and trajectory:
        steps.append({"type": "trajectory", "data": trajectory})
    reasoning = getattr(prediction, "reasoning", None)
    if reasoning:
        steps.append({"type": "reasoning", "data": str(reasoning)})
    for call in lm.history[before_len:]:
        steps.append(
            {
                "type": "lm_call",
                "model": call.get("model"),
                "messages": call.get("messages"),
                "response": call.get("outputs"),
                "usage": call.get("usage"),
            }
        )
    return steps


def total_usage(lm: "dspy.LM", before_len: int) -> dict:
    prompt = completion = 0
    for call in lm.history[before_len:]:
        usage = call.get("usage") or {}
        prompt += usage.get("prompt_tokens") or 0
        completion += usage.get("completion_tokens") or 0
    return {"promptTokens": prompt, "completionTokens": completion, "totalTokens": prompt + completion}


# ---------------------------------------------------------------------------
# Modes
# ---------------------------------------------------------------------------


def run_execute(spec: dict, module, lm) -> dict:
    started = time.perf_counter()
    before = len(lm.history)
    try:
        prediction = module(**(spec.get("inputs") or {}))
    except Exception as exc:  # noqa: BLE001
        return {"success": False, "error": f"Execution failed: {exc}", "detail": traceback.format_exc()[-1500:]}

    output_names = [f["name"] for f in spec["signature"].get("outputFields") or []]
    output = {name: _stringify(getattr(prediction, name, None)) for name in output_names}
    duration_ms = int((time.perf_counter() - started) * 1000)
    return {
        "success": True,
        "output": output,
        "durationMs": duration_ms,
        "usage": total_usage(lm, before),
        "trace": extract_trace(lm, prediction, before),
    }


def run_evaluate(spec: dict, module, lm) -> dict:
    from dspy.evaluate import Evaluate

    input_names = [f["name"] for f in spec["signature"].get("inputFields") or []]
    output_names = [f["name"] for f in spec["signature"].get("outputFields") or []]
    dataset = spec.get("dataset") or []
    if not dataset:
        return {"success": False, "error": "Dataset has no examples"}

    examples = [to_example(row, input_names) for row in dataset]
    metric = make_metric(spec.get("metric", "exact_match"), output_names)

    started = time.perf_counter()
    details: list[dict] = []

    def recording_metric(example, pred, trace=None):
        outcome = metric(example, pred, trace)
        details.append(
            {
                "inputs": {n: _stringify(getattr(example, n, None)) for n in input_names},
                "expected": {n: _stringify(getattr(example, n, None)) for n in output_names},
                "predicted": {n: _stringify(getattr(pred, n, None)) for n in output_names},
                "correct": bool(outcome) if not isinstance(outcome, float) else outcome >= 0.5,
            }
        )
        return outcome

    try:
        evaluator = Evaluate(devset=examples, metric=recording_metric, num_threads=1, display_progress=False, display_table=False)
        result = evaluator(module)
    except Exception as exc:  # noqa: BLE001
        return {"success": False, "error": f"Evaluation failed: {exc}", "detail": traceback.format_exc()[-1500:]}

    score = float(getattr(result, "score", result))
    correct = sum(1 for d in details if d["correct"])
    return {
        "success": True,
        "score": score,
        "totalExamples": len(examples),
        "correctExamples": correct,
        "durationMs": int((time.perf_counter() - started) * 1000),
        "details": details[:200],
    }


OPTIMIZER_LABEL_TO_STEPS = {
    "BootstrapFewShot": 1,
    "BootstrapFewShotWithRandomSearch": 1,
    "MIPROv2": 1,
    "COPRO": 1,
}


def run_optimize(spec: dict, module, lm) -> dict:
    from dspy.evaluate import Evaluate
    from dspy.teleprompt import COPRO, BootstrapFewShot, BootstrapFewShotWithRandomSearch, MIPROv2

    input_names = [f["name"] for f in spec["signature"].get("inputFields") or []]
    output_names = [f["name"] for f in spec["signature"].get("outputFields") or []]
    dataset = spec.get("dataset") or []
    if len(dataset) < 2:
        return {"success": False, "error": "Optimization needs at least 2 dataset examples"}

    examples = [to_example(row, input_names) for row in dataset]
    metric = make_metric(spec.get("metric", "exact_match"), output_names)
    max_demos = max(1, min(int(spec.get("maxDemos", 4)), len(examples)))
    optimizer_name = spec.get("optimizer", "BootstrapFewShot")

    log_lines: list[str] = []

    def log(msg: str) -> None:
        log_lines.append(msg)

    evaluator = Evaluate(devset=examples, metric=metric, num_threads=1, display_progress=False, display_table=False)

    started = time.perf_counter()
    log(f"Baseline evaluation over {len(examples)} example(s)...")
    try:
        baseline = float(getattr(evaluator(module), "score", 0.0))
    except Exception as exc:  # noqa: BLE001
        return {"success": False, "error": f"Baseline evaluation failed: {exc}", "detail": traceback.format_exc()[-1500:]}
    log(f"Baseline score: {baseline:.1f}")

    try:
        if optimizer_name == "MIPROv2":
            optimizer = MIPROv2(metric=metric, auto=None, num_threads=1, num_candidates=3, max_bootstrapped_demos=max_demos, max_labeled_demos=max_demos)
            log("Compiling with MIPROv2 (num_trials=6, minibatch=False)...")
            compiled = optimizer.compile(module, trainset=examples, num_trials=6, minibatch=False, requires_permission_to_run=False)
        elif optimizer_name == "COPRO":
            optimizer = COPRO(metric=metric, breadth=4, depth=2, track_stats=False)
            log("Compiling with COPRO (breadth=4, depth=2)...")
            compiled = optimizer.compile(module, trainset=examples, eval_kwargs={"num_threads": 1, "display_progress": False})
        elif optimizer_name == "BootstrapFewShotWithRandomSearch":
            optimizer = BootstrapFewShotWithRandomSearch(
                metric=metric, max_bootstrapped_demos=max_demos, max_labeled_demos=max_demos, num_candidate_programs=4, num_threads=1
            )
            log("Compiling with BootstrapFewShotWithRandomSearch (4 candidate programs)...")
            compiled = optimizer.compile(module, trainset=examples)
        else:
            optimizer = BootstrapFewShot(metric=metric, max_bootstrapped_demos=max_demos, max_labeled_demos=max_demos)
            log("Compiling with BootstrapFewShot...")
            compiled = optimizer.compile(module, trainset=examples)
    except Exception as exc:  # noqa: BLE001
        return {
            "success": False,
            "error": f"Optimization failed: {exc}",
            "detail": traceback.format_exc()[-1500:],
            "log": "\n".join(log_lines),
        }

    log("Re-evaluating the compiled program...")
    try:
        optimized = float(getattr(evaluator(compiled), "score", baseline))
    except Exception as exc:  # noqa: BLE001
        optimized = baseline
        log(f"Post-compile evaluation failed, keeping baseline score: {exc}")
    log(f"Optimized score: {optimized:.1f}")

    state = compiled.dump_state()
    demos_count = 0
    for predictor_state in (state.get("predict") if isinstance(state, dict) else None) or [state]:
        demos_count += len(predictor_state.get("demos") or []) if isinstance(predictor_state, dict) else 0

    return {
        "success": True,
        "baselineScore": baseline,
        "optimizedScore": optimized,
        "demosCount": demos_count,
        "durationMs": int((time.perf_counter() - started) * 1000),
        "compiledState": state,
        "log": "\n".join(log_lines),
    }


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------


def main() -> None:
    try:
        spec = json.loads(sys.stdin.read().lstrip("﻿").strip())
    except Exception as exc:  # noqa: BLE001
        _fail(f"Invalid input spec: {exc}")

    mode = spec.get("mode", "execute")
    if "signature" not in spec:
        _fail("Missing signature spec")

    try:
        lm = configure_lm(spec)
    except Exception as exc:  # noqa: BLE001
        _fail(f"Could not configure the LM: {exc}", traceback.format_exc()[-1000:])

    try:
        signature = build_signature(spec["signature"])
        module = build_module(spec.get("moduleType", "Predict"), signature)
    except Exception as exc:  # noqa: BLE001
        _fail(f"Could not build the DSPy program: {exc}", traceback.format_exc()[-1000:])

    compiled_state = spec.get("compiledState")
    if compiled_state:
        try:
            module.load_state(compiled_state)
        except Exception as exc:  # noqa: BLE001
            _fail(f"Could not load the compiled program state: {exc}")

    try:
        if mode == "evaluate":
            result = run_evaluate(spec, module, lm)
        elif mode == "optimize":
            result = run_optimize(spec, module, lm)
        else:
            result = run_execute(spec, module, lm)
    except Exception as exc:  # noqa: BLE001
        result = {"success": False, "error": f"Unhandled runner error: {exc}", "detail": traceback.format_exc()[-1500:]}

    _emit(result)


if __name__ == "__main__":
    main()
