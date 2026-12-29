# SAP Vision Inventory: demo guide

> **All data is simulated.** Nothing here is connected to a live SAP system or a real camera yet.

## What it shows

A pump factory needs to build 40 pumps. A camera looks at the component rack, and the workflow:

1. **Counts** the components from YOLO detections, ignoring weak and duplicate ones
2. **Reads SAP**: stock, bill of material, production order
3. **Compares** the camera count with SAP stock and decides per component:

   | Situation | What happens |
   |---|---|
   | Count matches | Nothing to do |
   | Small difference (up to 5 % and 250 USD) | Posted to SAP automatically |
   | Large difference | Supervisor must approve |
   | Camera unsure | Manual recount |

4. **Checks production**: how many pumps can be built, and which part is the bottleneck
5. **Fixes shortages**: transfer from another plant first, then buy from the best-scoring supplier. Purchases above 1000 USD need a manager.
6. **Summarises** with a local AI model and prepares an alert (not sent)

## Expected result of the default run

| Component | SAP | Camera | Decision | Then |
|---|---:|---:|---|---|
| Pump Housing | 42 | 42 | Match | Enough |
| Impeller | 40 | 38 | Auto-post | Transfer 2 from plant 1300 |
| Electric Motor | 30 | 24 | Approval | Transfer 6, buy 12 (1416 USD, manager approval) |
| Shaft Seal | 44 | 41 | Recount | Buy 10 (supplier minimum) |
| Bearing 6205 | 90 | 91 | Auto-post | Enough |
| Hex Bolt M12 | 400 | 400 | Match | Enough |

**22 of 40 pumps can be built now. The electric motor is the bottleneck.**

## Other scenarios

Send these in the JSON body to `POST http://localhost:5678/webhook/sap-vision-inventory`:

| Body | Shows |
|---|---|
| `{}` | The default run above |
| `{"scenario":"all_ok"}` | Everything matches, no action |
| `{"scenario":"blurry"}` | Bad photo: asks for a new one, writes nothing |
| `{"scenario":"sap_down"}` | SAP offline: 3 attempts, then stops safely |
| `{"build_quantity":10}` | A different order size |
| `{"ai_summary":false}` | Skips the AI step (faster) |

## Approving an item

Copy an `approval_id` from the reply, then send it to `POST http://localhost:5678/webhook/sap-vision-approval`:

```json
{"approval_id": "SCAN-...-STOCK-CP-4003", "decision": "approve", "approver": "Supervisor"}
```

Approvals only work for scans started through the webhook. n8n does not remember pending items from the editor's **Execute workflow** button.

## Calling it from Dify

In the HTTP Request node use `http://host.docker.internal:5678/webhook/sap-vision-inventory`, with body `{"ai_summary": false}` because Dify's own LLM writes the answer.

## Going live later

| Demo part | Replace with |
|---|---|
| Mock YOLO | A real YOLO service that sends `detections: [{class, confidence, bbox:[x,y,w,h]}]` to the webhook |
| Mock SAP | The tenant URL in `sap_base_url` (*Normalise Scan Request*) and in the section 6 nodes, plus SAP credentials |
| `Demo...` fields | Real SAP fields. Reserved quantity, price and quality score are invented names |
| Simulated alerts | A Teams, email or WhatsApp node |

The mock follows the style of SAP's OData APIs, but paths and fields must be checked against the real tenant. The webhooks have no login, so add authentication before using this outside your PC.
