# AI Vision Inventory to SAP: full explanation

> The camera and SAP are **simulated** today. The workflow logic, the calculations, the Dify connection and the AI model really run.

## 1. The idea in 30 seconds

"A factory wants to build 40 pumps. A camera counts the parts on the rack. The system compares that count with the stock in SAP, corrects small differences, asks a person about big ones, checks whether 40 pumps can be built, and arranges the missing parts. A manager can ask about all of this in a chat."

## 2. What is used

| Tool | Its job | Real or simulated |
|---|---|---|
| **Dify** | Chat screen. Takes the question and gives the answer | Real |
| **n8n** | Runs the whole process, step by step | Real |
| **Ollama, qwen2.5:7b** | AI model on this PC. Turns the data into an English answer | Real |
| **Docker** | Runs Dify and n8n on this PC | Real |
| **YOLO camera** | Detects and counts parts | Simulated |
| **SAP S/4HANA** | Stock, bill of material, orders, postings | Simulated by a second n8n workflow |

## 3. How everything connects

```text
User question
   |
   v
DIFY   User Input -> HTTP Request ----------------+
                                                  | POST /webhook/sap-vision-inventory
                                                  v
n8n    SAP Vision Inventory (main workflow)
          |  asks for the count, stock, BOM, orders; sends postings
          v
n8n    SAP + YOLO Mock Server (pretends to be the camera and SAP)
          |
          v
n8n    Full report (JSON) goes back to Dify
                                                  |
DIFY   LLM (qwen2.5:7b) <-------------------------+
   |
   v
Answer to the user
```

**How Dify is connected to n8n**

- n8n's main workflow starts with a **webhook**, which is a web address that waits for a request.
- Dify's **HTTP Request** node sends a POST request to it: `http://host.docker.internal:5678/webhook/sap-vision-inventory`
- `host.docker.internal` is used because Dify runs inside Docker. Inside a container, `localhost` means the container itself, not the PC.
- Dify blocks private addresses by default (SSRF protection). We allowed only this one address in Dify's `.env` file.
- n8n replies with a JSON report. The **LLM** node reads it with the user's question and writes the answer.

**Where the data comes from:** the mock server workflow, which holds invented demo data. It answers on SAP-style API paths, for example `API_MATERIAL_STOCK_SRV` for stock.

## 4. The n8n workflow, section by section

These match the coloured notes on the canvas.

### Section 1: Capture and YOLO detection

- It can start in three ways: from Dify or a camera (webhook), manually, or every night (switched off for now).
- It checks that the request is valid and the photo is clear. A blurry photo stops here and a new one is requested.
- YOLO returns one box per object with a confidence score. The workflow drops weak detections (below 0.5) and duplicates seen by two cameras.
- **In the demo:** 254 detections, minus 4 weak and 6 duplicates, leaves **244 objects counted**. One bolt box counts as 50 bolts.

### Section 2: Read SAP

- It gets a security token (SAP requires one before any posting).
- It reads the **stock**, the **bill of material** (parts in one pump) and the **production order**.
- If SAP doesn't answer, it tries 3 times and then stops safely. Nothing is posted.

### Section 3: Physical count vs SAP book stock

Each part gets one of four decisions:

| Decision | Rule | Demo example |
|---|---|---|
| **Match** | Count equals SAP | Pump Housing: 42 and 42 |
| **Auto-post** | Difference up to 5 % and 250 USD | Impeller: SAP 40, camera 38 |
| **Approval** | Larger difference | Electric Motor: SAP 30, camera 24 (-20 %, -570 USD) |
| **Recount** | Camera confidence below 0.65 | Shaft Seal: confidence 0.56 |

Auto-post creates a physical inventory document and posts the difference with SAP movement type **701** (more stock found) or **702** (less stock found).

### Section 4: Production check and replenishment

- Parts needed = parts per pump x 40 pumps.
- Free stock = usable stock minus stock reserved for other orders. If a count isn't confirmed yet, the lower number is used to be safe.
- **Result: only 22 of 40 pumps can be built.** 24 motors were counted and 2 are reserved, so 22 are free.

Missing parts are covered in this order:

1. **Transfer** from another plant with spare stock.
2. **Buy** from the best supplier. Score = 50 % price + 30 % delivery time + 20 % quality. Suppliers who would deliver too late are skipped if another can deliver on time.
3. Purchases above **1000 USD** wait for a manager.

| Part | Short | Solution |
|---|---:|---|
| Impeller | 2 | Transfer 2 from plant 1300 |
| Electric Motor | 18 | Transfer 6, buy 12 from RapidDrive (1416 USD, needs approval) |
| Shaft Seal | 3 | Buy 10 from FluidTech (minimum order is 10) |

### Section 5: AI summary, alerts and reply

- It builds one report with the counts, decisions, shortages, documents and pending approvals.
- **Code does all the calculations. The AI only writes the text.**
- When Dify asks, this section's AI summary is switched off, because Dify's own LLM writes the answer. It is used when the workflow is run from n8n.
- An alert is prepared for the right people, but not sent in the demo.
- It saves an audit log and sends the report back.

### Section 6: Human approval

- This is a separate entry point with its own webhook.
- A supervisor or manager sends the `approval_id` with approve or reject.
- Only after approval is it posted to the simulated SAP. A processed item can't be approved a second time.

## 5. Live demo order

1. **Dify chat:** ask *"How many pumps can we build now, and what is missing?"*
2. **Read the answer:** 22 pumps; missing 2 impellers, 18 motors and 3 shaft seals.
3. **n8n, Executions tab:** open the newest run and show the path it took.
4. **Walk through sections 1 to 5**, one sentence each.
5. **Show section 6** and explain that big decisions stay with a person.
6. **Finish with what is simulated** and what is needed to go live.

## 6. Questions sir may ask

**Is this connected to real SAP?**
No. The SAP trial we have doesn't allow external API access, so a second workflow plays the role of SAP. We need a tenant with API access and login details.

**Is YOLO really running?**
Not yet. The detections are simulated. The workflow already accepts detections from a real YOLO service through the same webhook.

**What changes when we go live?**
The SAP address and login, real SAP field names in place of a few demo ones, a real YOLO service, and a login on the webhooks. The main process stays the same.

**Can the AI give wrong numbers?**
The numbers are calculated by code, so the report is reliable. The AI rewrites them as text and could still make a mistake, so the n8n report is the one to trust.

**Why use both n8n and Dify?**
n8n is good at running processes and connecting systems. Dify is good at chat and AI. Each does its own part.

**Does our data go to the internet?**
The AI model runs on this PC, so the inventory data and questions aren't sent to an outside AI service.

**Can I ask about 60 pumps?**
Not from the chat yet. It always plans for 40. Reading the number from the question is the next improvement.
