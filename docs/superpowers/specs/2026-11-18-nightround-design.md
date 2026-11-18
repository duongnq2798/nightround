# Nightround: thiết kế chi tiết

*Spec ngày 18/11/2026. Ý tưởng và lý do chọn nằm ở `reports/Chốt ý tưởng Codegeist 2026.md`. Căn cứ kỹ thuật nằm ở `research_notes/Chốt ý tưởng Codegeist 2026/technical_feasibility.md`, căn cứ chuyên ngành ở `complaint_vigilance.md` (cùng thư mục). Spec viết bằng tiếng Việt, tên kỹ thuật giữ tiếng Anh.*

## 1. Mục tiêu và thước đo thành công

**Mục tiêu:** giải nhất hạng mục *Apps for Specialized Industries* của Codegeist 2026, cộng bonus *Best app with Atlassian MCP*. Bài vẫn đủ điều kiện *Best Agents*.

**Ràng buộc:**
- Một người làm, chỉ phần mềm, hơn 60 giờ/tuần, Claude Code đảm nhận mọi kỹ năng.
- Hạn chót 22/12/2026 12:00 PT, tức 23/12 03:00 giờ Việt Nam. Kế hoạch nộp ngày 20/12.
- App phải cài được bằng Forge installation link lên demo site của giám khảo (Enterprise Jira, JSM, Confluence và Rovo) và chạy được đến hết đợt chấm (~3/2/2027).

**Thước đo thành công:**
1. Giám khảo cài app trên một site trống, chạy wizard, nạp dữ liệu mẫu và tự đi hết luồng demo trong dưới 5 phút mà không cần hỏi ai.
2. Khoảnh khắc 10 giây giống hệt nhau trên site giám khảo và trong video: rà 412 request đã đóng, tìm ra 7 khiếu nại bị bỏ sót, mỗi cái kèm đoạn trích.
3. Bộ test mù đạt recall ≥ 90% và tỉ lệ báo nhầm ≤ 20%. Con số thật được công bố, kể cả khi thấp hơn mục tiêu.
4. Chi phí Forge LLM từ giờ đến hết đợt chấm nằm trong khoảng $50–80.

**Định vị:** *"Phần lớn khiếu nại về thiết bị y tế không trông giống khiếu nại. Chúng đến dưới dạng một ticket hỗ trợ bình thường, và bị đóng."* App chỉ **hỗ trợ ra quyết định**: không phải phần mềm đã thẩm định, không thay người chịu trách nhiệm, không nộp báo cáo lên cơ quan quản lý.

## 2. Phạm vi

**Làm:**
1. **Cổng kết luận:** mọi request trong project được bảo vệ phải có kết luận "có hoặc không phải khiếu nại" thì mới Resolve được.
2. **Night round (rà soát hồi tố):** quét các request đã đóng trong N ngày, liệt kê các khiếu nại có thể bị bỏ sót kèm bằng chứng, rồi mở lại hàng loạt để đánh giá.
3. **Ngữ cảnh thiết bị và lô:** đọc UDI (GS1, HIBCC) và số lô trong ticket, tra trong Jira Assets, đếm cụm khiếu nại theo lô.
4. **Rovo agent "Complaint Auditor"** và **`rovo:mcp`** với 4 tool chỉ đọc.

**Không làm** (để tránh đụng Vigil và Fair Reply, và để kịp hạn):
- Không tính hạn báo cáo FDA/EU đầy đủ. App chỉ hiện "Reportability assessment needed" và số ngày kể từ ngày 0.
- Không nộp báo cáo, không làm chữ ký điện tử Part 11, không làm CAPA (chỉ gắn cờ "Consider CAPA").
- Không có module trên portal khách hàng.
- Không dùng Teamwork Graph, không dùng server ngoài hay LLM bên ngoài.
- Chỉ xử lý ticket tiếng Anh.

## 3. Kiến trúc

Một Forge app duy nhất, runtime `nodejs24.x`. Mọi giao diện viết bằng Custom UI (React + Atlaskit, theo Atlassian Design System).

### 3.1 Module

| Module | Key đề xuất | Vai trò |
|---|---|---|
| `jira:issuePanel` | `nightround-panel` ("Complaint determination") | Gợi ý phân loại, bằng chứng, thiết bị và lô, form kết luận |
| `jiraServiceManagement:queuePage` | `nightround-queue` ("Night round") | Chạy rà soát hồi tố, xem kết quả, mở lại hàng loạt, tab Lots, xuất CSV |
| `jira:adminPage` | `nightround-setup` ("Nightround setup") | Wizard cài đặt, danh sách reviewer, bảng chẩn đoán, đồng hồ chi phí |
| `jira:workflowValidator` | `nightround-gate` | Jira expression, chặn Resolve khi thiếu kết luận |
| `jira:entityProperty` | `nightround-index` | Đánh chỉ mục hai issue property để dùng trong JQL |
| `trigger` | `on-issue-created` (`avi:jira:created:issue`) | Đẩy job phân loại vào queue |
| `trigger` | `on-issue-updated` (`avi:jira:updated:issue`) | Lưới an toàn: mở lại ticket bị Resolve khi chưa có kết luận |
| `consumer` | `triage-queue`, `scan-queue` | Phân loại từng ticket; quét theo lô 50 ticket, tối đa 900 giây mỗi job |
| `rovo:agent` | `complaint-auditor` | Agent hỏi đáp |
| `action` ×8 | xem §8 và §14.3 | Đều là `GET` |
| `rovo:skill` ×3 | xem §14.4 | Skill theo chuẩn agentskills.io, gắn vào `complaint-auditor` |
| `rovo:mcp` | `nightround-mcp` | Đưa 8 action ra cho Claude, Cursor và các MCP client khác |
| `automation:actionProvider` | `nightround-automation` | Chỉ có nếu spike S11 đạt (§14.2) |
| `sql`, `llm`, KVS, Forge Realtime | n/a | Lưu trữ, Haiku, cấu hình, đẩy tiến độ |

### 3.2 Ghi dưới tên ai

| Thao tác | Danh tính | Lý do |
|---|---|---|
| Ghi kết luận, mở lại ticket, comment khi mở lại | `asUser` | Nhật ký phải ghi đúng người quyết định |
| Phân loại ngầm, đọc ticket khi quét | `asApp` | Không có người dùng trong async consumer |
| Lưới an toàn mở lại ticket và comment | `asApp` | Trigger không có người dùng; comment ghi rõ là do Nightround |
| Mọi lời gọi Assets | `asUser`, chỉ từ thao tác bấm trên UI | `asApp` bị 401 ([ECO-1808](https://jira.atlassian.com/browse/ECO-1808)) |
| Action của Rovo và MCP | `asUser` | MCP chặn `asApp`; phải tôn trọng quyền xem của người gọi |
| Nạp dữ liệu mẫu | `asUser` (admin đang bấm) | Tránh lỗi thiếu quyền của app user trong project JSM |

### 3.3 Cấu trúc code

- `packages/`: TypeScript thuần, không phụ thuộc Forge, dùng chung cho app, CLI và bộ đo (§14.6).
  - `udi`: bộ đọc UDI và số lô.
  - `contract`: từ vựng, schema của issue property, kiểm tra hợp lệ của kết luận, mã băm.
  - `screening`: bộ phân loại (lexicon, phủ định, chấm điểm, gộp kết quả, kiểm tra đoạn trích).
  - `cli`: lệnh `nightround`.
- `apps/forge/`: app Forge.
  - `src/domain/`: logic riêng của app, như trần chi phí.
  - `src/infra/`: adapter cho Jira, JSM, Assets (`DeviceRegistry`), SQL, KVS, LLM, Realtime.
  - `src/handlers/`: resolver, trigger, consumer, action.
  - `static/app/`: Custom UI, một bản build Vite với nhiều entry HTML.
  - `fixtures/`: dữ liệu mẫu (JSON) và bộ sinh ticket thường.
- `skills/`: SKILL.md cho `rovo:skill` và agent bên ngoài.
- `eval/`: bộ test mù và bộ dev.

## 4. Mô hình dữ liệu

**Nguyên tắc:** Forge SQL là nguồn sự thật, ghi theo kiểu chỉ thêm. Issue property chỉ là bản sao để validator và JQL đọc. Panel so mã băm giữa hai bên; lệch thì hiện "Determination record mismatch".

### 4.1 Issue property

| Key | Nội dung |
|---|---|
| `nightround-triage` | `schemaVersion`, `verdict` (`likely` / `possible` / `unlikely`), `score` 0–100, `harmSignal` (bool), `howTo` (bool), `categories[]`, `evidence[]` gồm `{quote, source, author, at}`, `ae` (3 dữ kiện sự cố do LLM gợi ý, có thể `null`), `udis[]` và `lots[]` đọc được, `rulesVersion`, `model`, `mode` (`hybrid` / `rules-only`), `at` |
| `nightround-determination` | `schemaVersion`, `outcome` (`COMPLAINT` / `NOT_COMPLAINT`), `path` (`fast` / `reviewer`), `decidedBy`, `decidedAt`, `recordId`, `hash` |
| `nightround-seed` | Chỉ có trên dữ liệu mẫu: `{schemaVersion, id, historical}` |

Schema chính thức của ba property nằm trong `packages/contract` (§14.5).

`nightround-index` đánh chỉ mục `nightround-triage.verdict` và `nightround-determination.outcome` cho JQL.

### 4.2 Bảng Forge SQL

| Bảng | Cột chính |
|---|---|
| `determination` | `id`, `issue_key`, `outcome`, `allegation_quote`, `categories` (JSON), `ae_death`, `ae_serious_injury`, `ae_malfunction` (`YES`/`NO`/`UNKNOWN`), `day_zero`, `day_zero_source`, `rationale`, `reportability_flag`, `path` (`fast` / `reviewer`), `decided_by`, `decided_at`, `supersedes_id`, `hash` |
| `complaint_index` | `issue_key`, `udi_di`, `lot`, `categories`, `received_at`, `outcome` |
| `scan` | `id`, `project_key`, `window_days`, `started_by`, `started_at`, `finished_at`, `status` (`running` / `done` / `partial` / `failed`), `cursor`, `total`, `reviewed`, `candidates`, `llm_calls` |
| `finding` | `scan_id`, `issue_key` (khóa duy nhất theo cặp), `score`, `verdict`, `harm_signal`, `evidence` (JSON), `status` (`open` / `reopened` / `dismissed`), `actor`, `reason`, `updated_at` |
| `triage_cache` | `content_hash` và `llm_policy` (khóa ghép), `result` (JSON), `rules_version`, `model`, `created_at` |
| `usage` | `day`, `llm_calls`, `input_tokens`, `output_tokens`, `scans` |
| `device_product`, `device_lot` | Sổ thiết bị dự phòng khi không có Assets |

`rationale` bắt buộc khi `outcome = NOT_COMPLAINT`. `reportability_flag` bật khi `outcome = COMPLAINT` và có ít nhất một dữ kiện sự cố là `YES` hoặc `UNKNOWN`.

### 4.3 Jira Assets

Schema "Nightround Devices":
- **Product:** Name, UDI-DI (GTIN-14), Model, FDA product code, Markets.
- **Lot:** Lot number, Product (tham chiếu), Manufactured, Expiry, Quantity.

App truy cập qua interface `DeviceRegistry` với hai adapter, `AssetsRegistry` và `SqlRegistry`. Wizard chọn adapter theo kết quả kiểm tra Assets.

### 4.4 KVS

`settings`: project được bảo vệ, danh sách reviewer (account ID), cửa sổ quét mặc định, ngưỡng cụm lô, trần chi phí, model đang dùng, trạng thái validator. `setup`: tiến độ từng bước của wizard, cờ `seedingInProgress`.

### 4.5 Dữ liệu bệnh nhân

Chỉ lưu khóa, ngày và đoạn trích ngắn (tối đa 300 ký tự). Không lưu tên, địa chỉ hay số điện thoại. Khi gỡ app, Forge xóa toàn bộ dữ liệu của app.

## 5. Bộ máy phân loại

### 5.1 Quy trình cho mỗi ticket

1. **Chuẩn hóa:** gộp summary, description và mọi comment (ADF sang văn bản thuần), giữ vị trí và nguồn của từng đoạn. Quy tắc chạy trên toàn bộ văn bản. Chỉ phần gửi cho LLM bị cắt ở 6.000 ký tự, giữ thứ tự các đoạn.
2. **Cache:** băm nội dung; nếu `triage_cache` có cùng mã băm, cùng `llmPolicy` và cùng `rulesVersion` thì dùng luôn. Kết quả chỉ quy tắc do chạm trần hoặc LLM lỗi không được ghi vào cache, để lần sau còn gọi LLM.
3. **Lọc tất định** (`src/domain/classifier`):
   - Lexicon theo 7 nhóm khiếm khuyết của ISO 13485 §3.4: identity, quality, durability, reliability, usability, safety, performance.
   - Tín hiệu tổn hại riêng: hospitalized, ER visit, DKA, hyperglycemia, hypoglycemia, burn, shock, seizure, surgery, died, kèm số đo bất thường như "glucose 320".
   - Phủ định theo cửa sổ 5 từ trước cụm khớp: no, not, never, without, denies và các dạng n't. Phủ định dừng ở ranh giới mệnh đề: dấu câu, xuống dòng, but, however, when, while, because, and, so, then và một số từ nối khác.
   - Câu hỏi hướng dẫn sử dụng ("how do I", "can I") chỉ được gắn cờ `howTo`, **không** bị trừ điểm (§15).
   - Kết quả: `score`, `harmSignal` và các đoạn khớp.
4. **Ngưỡng, theo hai đường (§15 mục 9):**
   - **Triage trực tiếp** (trigger khi tạo ticket, nút "Re-run triage", Resolve gate): luôn gọi Haiku (`llmPolicy: 'always'`), kể cả khi quy tắc kết luận `unlikely`, miễn là còn dưới trần ở §5.3. Chạm trần thì dùng kết quả tất định và hiện huy hiệu "Rules only".
   - **Night round** (quét hàng loạt, `llmPolicy: 'when-flagged'`): `score < 25` và không có tín hiệu tổn hại thì kết luận `unlikely`, không gọi LLM. Ngược lại thì gọi Haiku.
   - Giá trị 25 là điểm xuất phát, được chỉnh theo bộ phát triển (§11), không chỉnh theo bộ test mù.
5. **Haiku xác nhận:** system prompt chứa định nghĩa ISO 13485 §3.4 và yêu cầu trả JSON:
   ```json
   {"assessment":"likely|possible|unlikely","categories":["performance"],
    "evidence":[{"quote":"...","source":"comment:10023"}],
    "ae":{"death":"no","serious_injury":"unknown","malfunction":"yes"},
    "rationale":"<= 40 words"}
   ```
   - Parse lỗi thì thử lại một lần, vẫn lỗi thì dùng kết quả tất định.
   - **Chống bịa:** đoạn trích nào không phải chuỗi con chính xác của nguồn đã nêu thì bị bỏ. Không còn đoạn hợp lệ thì dùng kết quả tất định.
6. **Gộp kết quả:** khi kết quả LLM dùng được (kết luận `unlikely`, hoặc còn ít nhất một đoạn trích hợp lệ), kết luận của LLM là kết luận chính, để LLM hạ được báo động nhầm. Sàn an toàn: nếu quy tắc thấy tín hiệu tổn hại, hoặc quy tắc kết luận `likely`, kết quả không thấp hơn `possible` (§15).

Mỗi lần chỉnh lexicon hay prompt thì tăng `rulesVersion`, để cache cũ tự hết hiệu lực.

### 5.2 Đọc UDI và số lô (`packages/udi`)

| Dạng | Quy tắc | Kiểm tra |
|---|---|---|
| GS1 có ngoặc | `(01)` GTIN-14, `(17)` hạn dùng YYMMDD, `(11)` ngày sản xuất, `(10)` lô, `(21)` serial | Chữ số kiểm tra mod 10 của GTIN |
| GS1 dạng thô | Các trường có độ dài thay đổi ngăn bởi ký tự GS (ASCII 29), có thể có tiền tố `]d2` / `]C1` | Như trên |
| HIBCC | Bắt đầu bằng `+`, LIC 4 ký tự, mã sản phẩm, đơn vị đo, ký tự kiểm tra; dữ liệu phụ dạng `/$$` hoặc `/$` cho lô | Ký tự kiểm tra mod 43 |
| Văn bản tự do | `lot`, `lot no`, `batch` theo sau là mã chữ số | Không |

Dữ liệu mẫu dùng GTIN với tiền tố GS1 952, dải dành riêng cho ví dụ và minh họa: `09520000123451` và `09520000123468`.

### 5.3 Model và chi phí

- Lúc chạy, app gọi `list()` và chọn model Haiku mới nhất đang ACTIVE. Không có Haiku thì dùng `claude-sonnet-4-6`. Không truyền `temperature`, vì các model mới từ chối tham số này.
- **Trần mặc định cho mỗi lượt cài:** 300 lượt gọi LLM mỗi ngày, mỗi lượt quét tối đa 500 ticket, tối đa 3 lượt quét mỗi ngày. Triage trực tiếp và Night round dùng chung trần này; triage trực tiếp tốn một lượt cho mỗi ticket mới.
- Chạm trần hoặc LLM lỗi thì chuyển sang chế độ chỉ quy tắc, hiện huy hiệu "Rules only".
- Công tắc khẩn toàn cục: biến `NIGHTROUND_LLM_ENABLED` đặt bằng `forge variables`.
- LLM chỉ được gọi trong async consumer, không gọi trong UI resolver, để tránh giới hạn 25 giây.
- Đặt cảnh báo chi phí trên tài khoản developer cho đến 3/2/2027.

## 6. Màn hình và luồng người dùng

### 6.1 Panel "Complaint determination"

- **Chip trạng thái:** "Determination required" (cam), "Complaint" (đỏ), "Not a complaint" (xanh).
- **Thẻ gợi ý:** mức độ, đoạn trích tô đậm kèm nguồn, nhóm khiếm khuyết, chế độ (hybrid / rules only), nút "Re-run triage". Nút này đẩy job vào queue, kết quả về qua Realtime.
- **Thẻ thiết bị:** Product và Lot từ `DeviceRegistry`, dòng cụm "Lot 2406A: 3 complaints in 10 days" mở tab Lots.
- **Hai đường kết luận:**
  - **Đường nhanh:** ticket `unlikely`, không có tín hiệu tổn hại. Agent bất kỳ bấm "Not a complaint: routine request", lý do mẫu được điền sẵn và sửa được. Lý do: sàng lọc bởi nhân viên được đào tạo là cách làm phổ biến; điều luật cấm là đóng ticket mà *không* đánh giá.
  - **Đường reviewer:** ticket `possible` hoặc `likely`, hoặc có tín hiệu tổn hại. Chỉ người trong danh sách reviewer mới gửi được form đầy đủ. Người khác thấy form ở chế độ chỉ đọc và lời nhắc "A complaint reviewer must decide".
- **Form đầy đủ:** kết quả; đoạn trích lời cáo buộc (điền sẵn); nhóm khiếm khuyết; 3 dữ kiện sự cố; ngày 0 kèm nguồn (mặc định là ngày tạo ticket, nhưng gợi ý ngày sớm hơn nếu comment nhắc tới); lý do.
- **Sau khi chọn Complaint:** banner "Reportability assessment needed: FDA 21 CFR 803 / EU MDR Art. 87, N days since day 0".
- **Thông báo của validator:** *"A complaint determination by a designated reviewer is required before resolving (ISO 13485 §8.2.2)."*

### 6.2 Trang "Night round"

- **Trạng thái ban đầu:** một câu giải thích về Beta Bionics, chọn project và cửa sổ (30, 90, 365 ngày), nút **Start night round**.
- **Khi chạy:**
  - JQL: `project = X AND statusCategory = Done AND resolved >= -Nd`. Ticket đã có bản ghi trong bảng `determination` được đếm là "already evaluated" và không thành ứng viên. Không dựa vào `IS EMPTY` trên issue property, vì Atlassian không tài liệu hóa toán tử này cho entity property (§15).
  - Thanh tiến độ trực tiếp: "Reviewed 180 / 412 closed requests · 2 already evaluated · 5 possible missed complaints".
  - Mỗi phát hiện hiện thành một thẻ ngay khi có.
- **Kết quả:** xếp theo điểm, tín hiệu tổn hại lên đầu.
  - Mỗi thẻ: key, tiêu đề, ngày đóng, người đóng, đoạn trích, huy hiệu tổn hại.
  - **Reopen for determination** (chọn nhiều): chuyển ticket về trạng thái đang xử lý bằng transition tìm theo status category, thêm internal comment *"Reopened by Night round #12: possible unevaluated complaint"*, cập nhật `finding.status`.
  - **Dismiss**: bắt buộc nhập lý do.
- **Tab Lots:** bảng lô với số khiếu nại trong 30 ngày, ngưỡng cờ "Consider CAPA" mặc định là 3.
- **Xuất CSV:** mọi phát hiện của một lượt quét cùng trạng thái xử lý.

### 6.3 Wizard "Nightround setup"

1. **Project:** tạo project demo "Corvane Support" (key `CORV`) từ template JSM có sẵn, hoặc chọn project có sẵn để bảo vệ.
2. **Dữ liệu mẫu:** nạp theo §7.
3. **Thiết bị:** tạo schema Assets và nạp 2 sản phẩm, 6 lô. Nếu không được thì chuyển sang sổ thiết bị trong SQL.
4. **Cổng chặn:** thử gắn validator tự động vào **mọi transition đi vào status thuộc nhóm Done**, gồm cả "Cancel request", vì request bị hủy vẫn có thể chứa khiếu nại (xem §10, spike S2). Nếu không được thì hiện GIF hướng dẫn 60 giây và nút **Verify**; trong lúc đó bật trigger lưới an toàn.
5. **MCP (tùy chọn):** hướng dẫn bật "Expose tools via external MCP endpoint" và hiện lệnh `claude mcp add --transport http nightround https://mcp.atlassian.com/forge/<appId>`.

Trang này còn có **danh sách reviewer** (user picker, mặc định là người chạy wizard), **bảng chẩn đoán** (LLM và model, Assets, validator, lưới an toàn, số lượt dùng hôm nay so với trần) và nút **Remove demo data**.

## 7. Dữ liệu mẫu

- **Công ty hư cấu:** Corvane Medical. Tuần 1 kiểm tra để tên không trùng công ty thật; trùng thì đổi.
- **Thiết bị:** Corvane Tidal (máy bơm insulin dạng dán, GTIN `09520000123451`) và Corvane Pulse (máy bơm truyền dịch, GTIN `09520000123468`); 6 lô, trong đó lô `2406A` có sẵn 2 khiếu nại đã kết luận.
- **412 request đã đóng:**
  - 7 khiếu nại ẩn, đóng như câu hỏi hướng dẫn sử dụng, phỏng theo các tình huống trong thư cảnh cáo FDA (rò rỉ, tắc nghẽn, báo động không kêu, đọc sai).
  - Khoảng 15 ticket gài bẫy: phủ định, tổn hại không do thiết bị, câu hỏi giả định.
  - Phần còn lại là ticket thường (hóa đơn, giao hàng, đào tạo, tài khoản), sinh từ mẫu với seed cố định.
- **6 request đang mở**, trong đó có ticket chính của demo: *"Occlusion alarm keeps going off, my patient's glucose went up to 320"*, kèm UDI của lô `2406A`.
- Khoảng 40 ticket viết tay, lưu trong `fixtures/` dạng JSON.

**Cách nạp:**
- Wizard gọi resolver theo đợt 20 ticket, `asUser`, mỗi đợt dưới 25 giây, có thanh tiến độ. Tổng khoảng 2–3 phút.
- 2 khiếu nại đã kết luận của lô `2406A` được nạp kèm bản ghi `determination`, `complaint_index` và issue property, như thể reviewer đã xử lý trước đó.
- Mọi ticket mẫu mang `nightround-seed`. Ticket lịch sử (`historical: true`) được trigger phân loại và trigger lưới an toàn bỏ qua, nên chỉ lượt Night round mới tìm ra chúng. Hai trigger cũng bỏ qua mọi sự kiện khi cờ `seedingInProgress` đang bật.
- Nạp lại an toàn: mã seed lưu trên property, lần chạy sau bỏ qua ticket đã có.
- **Thứ tự bắt buộc:** nạp dữ liệu trước, gắn cổng chặn sau.
- **Hạn chế về ngày:** API không đặt lùi được ngày tạo và ngày đóng, nên trên site giám khảo mọi ticket mang ngày nạp. Site quay video dùng CSV importer của Jira để có lịch sử 90 ngày. Comment trong ticket mang mốc thời gian của câu chuyện ở cả hai nơi.
- **Remove demo data:** xóa project `CORV`; project nằm trong thùng rác và khôi phục được.

## 8. Rovo agent và MCP

**Agent "Complaint Auditor":**
- Prompt chứa định nghĩa ISO 13485 §3.4, luôn dẫn issue key và đoạn trích, không bao giờ tự kết luận về nghĩa vụ báo cáo, nhắc rằng đây chỉ là hỗ trợ ra quyết định.
- Câu mở đầu:
  - "Which closed requests in the last 90 days were never evaluated as complaints?"
  - "Which lots have complaint clusters this month?"
  - "Prepare the complaint file for CORV-123."

**Action (đều là `GET`, cũng là tool của `rovo:mcp`).** Bốn action dưới đây là bản đầu; §14.3 thêm bốn action nữa.

| Action | Input | Trả về |
|---|---|---|
| `find-unevaluated-complaints` | `projectKey`, `days` | Ticket đã đóng mà chưa có kết luận (JQL lấy ticket đã đóng, bảng `determination` loại ticket đã kết luận), kèm triage và phát hiện từ lượt quét gần nhất |
| `get-complaint-file` | `issueKey` | Kết luận hiện hành và lịch sử sửa, bằng chứng, thiết bị và lô, dòng thời gian, các khiếu nại cùng lô; trình bày theo dạng hồ sơ cho buổi audit |
| `lot-complaint-summary` | `days`, `lot` (tùy chọn) | Cụm khiếu nại theo lô và cờ "Consider CAPA" |
| `get-night-round-results` | `scanId` (tùy chọn) | Phát hiện của một lượt quét, mặc định là lượt gần nhất |

**Bảo mật:** dữ liệu trong SQL không tự tuân theo quyền Jira. Mọi action chạy `asUser` và lọc kết quả bằng một truy vấn JQL theo danh sách key dưới quyền người gọi. Ticket nào người gọi không xem được thì không bị lộ dữ liệu. Lỗi thì `throw Error` với thông báo rõ.

## 9. Xử lý lỗi

| Sự cố | Cách xử lý |
|---|---|
| Không gắn được validator | Bật lưới an toàn, panel hiện "Gate not active", wizard hướng dẫn gắn tay |
| Lưới an toàn phát hiện ticket bị Resolve khi thiếu kết luận | Chuyển ticket về trạng thái đang xử lý và thêm internal comment giải thích. Bỏ qua sự kiện do chính app tạo (`selfGenerated`) |
| LLM lỗi, quá thời gian hoặc chạm trần | Chế độ chỉ quy tắc, huy hiệu "Rules only", job thử lại tối đa 3 lần bằng `retryAfter` |
| Assets lỗi 401 hoặc không có | `SqlRegistry`, ghi lý do vào bảng chẩn đoán |
| Job quét bị ngắt | `scan.cursor` cho phép chạy tiếp, khóa duy nhất (scan, issue) chống ghi trùng, trạng thái `partial` |
| Jira trả 429 | Chờ theo `Retry-After`, đẩy lại job |
| Realtime mất kết nối | Trang hỏi lại tiến độ mỗi 5 giây |
| Nạp dữ liệu bị ngắt | Chạy lại từ wizard, bỏ qua ticket đã có mã seed |
| Bản ghi SQL và issue property lệch nhau | Panel hiện cảnh báo mismatch và cho reviewer ghi lại kết luận |

## 10. Spike tuần 1 và điều kiện quyết định

| # | Thử | Thành công nghĩa là | Nếu thất bại |
|---|---|---|---|
| S1 | `forge site provision`, kiểm tra Rovo Chat, Assets workspace, template JSM có transition Resolve | Đủ cả ba | Ghi lại khác biệt, chỉnh wizard |
| S2 | Gắn validator: `POST /rest/api/3/workflows/create` tạo workflow mới đã có rule rồi gán cho project demo; sau đó thử `workflows/update` trên project có sẵn | Ticket bị chặn khi thiếu property | Gắn tay có GIF hướng dẫn, cộng lưới an toàn |
| S3 | Cú pháp Jira expression đọc issue property trong validator (`issue.properties[...]`) | Expression trả đúng true/false | Chuyển sang validator dạng function |
| S4 | `jira:entityProperty` và JQL trên property: lọc theo `nightround-triage.verdict` và `nightround-determination.outcome`; thử thêm `IS EMPTY` | Lọc theo giá trị chạy đúng | Dùng label `nightround-unevaluated`. Việc loại ticket đã kết luận luôn dựa vào bảng SQL |
| S5 | Nạp Assets `asUser` từ admin page, đọc bằng `POST /object/aql` | Tạo và đọc được | `SqlRegistry` là mặc định |
| S6 | `rovo:agent` + 1 action + `rovo:mcp`, gọi từ Claude Code | Agent và MCP trả dữ liệu | Giữ agent, MCP thành tùy chọn trong video |
| S7 | Độ trễ của Forge LLM với Haiku trong async consumer; `list()` trả về model nào | p95 dưới 10 giây cho mỗi ticket | Giảm kích thước prompt, tăng ngưỡng lọc |
| S8 | Tạo project JSM `asUser` và tạo issue kèm `properties` trong lệnh create | Tạo được | Tạo issue rồi ghi property riêng |
| S9 | `apps/forge` import `@nightround/*` từ npm workspace; `forge deploy` đóng gói được và function chạy được | Deploy và chạy được | Bước build chép `dist` của các package vào `apps/forge/src/vendor/` |
| S10 | `rovo:skill` trỏ tới `skills/complaint-triage/` (SKILL.md theo agentskills.io), gắn vào agent; cùng thư mục đó cài vào Claude Code, gọi MCP endpoint của app | Agent Rovo dùng skill; Claude Code gọi được tool | Agent Rovo giữ hướng dẫn trong prompt; skill chỉ dành cho agent bên ngoài |
| S11 | `automation:actionProvider` chạy trong luật Automation của project JSM; smart value `{{issue.properties."nightround-determination".outcome}}` đọc được | Cả hai chạy | Bỏ action; mẫu luật Automation chỉ dùng điều kiện JQL và smart value |

**Ngày 24/11** chốt cách chặn Resolve và có dùng Assets hay không. Nếu Devpost có bài trùng 1:1 với Night round trong tuần 1, chuyển sang phương án dự phòng CAPA/SCAR trong tài liệu chốt ý tưởng.

## 11. Kiểm thử

- **Unit test (Vitest)** cho toàn bộ `packages/` và `apps/forge/src/domain`: lexicon, phủ định, ngưỡng, gộp kết quả, kiểm tra đoạn trích, chống prompt injection, GS1 (kể cả chữ số kiểm tra sai), HIBCC (mod 43), số lô tự do, kiểm tra hợp lệ của kết luận, trần chi phí, các lệnh CLI.
- **Bộ test mù** (`eval/blind/`), 30 tình huống viết **trước** khi viết quy tắc, phỏng theo thư cảnh cáo FDA. Một subagent chưa từng thấy quy tắc viết bộ này từ ma trận tình huống; sau đó khóa bằng sha256, có test chặn nếu file đổi. Không chỉnh quy tắc theo nó, và CI không chặn theo nó; số đo chỉ để báo cáo. `npm run eval:blind` in recall và tỉ lệ báo nhầm.
- **Bộ phát triển** (`eval/dev/`): bắt đầu với 12 ticket viết tay, tăng dần tới khoảng 40; được phép chỉnh quy tắc theo. CI chặn khi recall của bộ dev dưới 85%.
- **Bộ phát triển thứ hai** (`eval/dev2/`, 40 ticket): một subagent chưa từng thấy lexicon, bộ dev hay bộ mù viết từ ma trận văn phong (tóm tắt cụt của agent, thread dài, lời người thứ ba, tiếng Anh không bản ngữ, khiếu nại giấu trong yêu cầu thanh toán hay giao hàng, ca âm tính khó). Được phép chỉnh quy tắc theo. CI chặn khi recall của dev2 dưới 85% (§15 mục 9).
- **Tích hợp:** `forge tunnel` trên site dev. Mỗi luồng A, B, C có checklist kiểm tra tay.
- **Thử như giám khảo:** deploy production, cài bằng installation link trên một site thứ hai sạch, bấm giờ đi theo hướng dẫn. Mục tiêu dưới 5 phút.

## 12. Lịch

| Tuần | Việc | Mốc |
|---|---|---|
| 1 (18–24/11) | Spike S1–S11; kế hoạch 1 (lõi phân loại, UDI, data contract, CLI, bộ test mù và bộ dev) chạy song song vì không cần site; khung dự án Forge; kiểm tra tên Corvane | 24/11: chốt cách chặn và Assets |
| 2 (25/11–1/12) | Lớp SQL, trigger phân loại, panel, form kết luận, validator (lõi đã xong ở tuần 1) | Luồng A chạy được |
| 3 (2–8/12) | Night round (quét, trang, Realtime, mở lại, Lots, CSV), wizard nạp dữ liệu, fixtures | Khoảnh khắc 10 giây chạy được |
| 4 (9–15/12) | Agent, 4 action, `rovo:mcp`, bảng chẩn đoán, trau chuốt giao diện. **Khóa manifest và scopes ngày 13/12**, deploy production, thử installation link | Cài như giám khảo đạt |
| 5 (16–22/12) | Site quay video (CSV import), video dưới 5 phút, bài Devpost có bảng "khác gì Vigil và Fair Reply", hướng dẫn cho giám khảo, hồi quy cuối. **Nộp 20/12** | Đã nộp, còn 21–22/12 dự phòng |

Mỗi thứ Hai kiểm tra Devpost xem có bài trùng hay không.

## 13. Quyết định đã chốt

| Ngày | Quyết định | Lý do |
|---|---|---|
| 18/11 | Tên Nightround | Ẩn dụ ca trực đêm đi kiểm tra từng ticket đã đóng |
| 18/11 | Forge LLM với Haiku, không dùng DeepSeek | DeepSeek lưu dữ liệu tại Trung Quốc theo chính sách của họ, cần quyền egress khi cài, và chỉ tiết kiệm khoảng $30–60. Forge LLM giữ dữ liệu trong Atlassian, cho phép nói "patient data never leaves your site" |
| 18/11 | Hướng A: chặn cứng trong JSM | Đủ ba điểm khác biệt; hướng B để email "đã giải quyết" đến tay khách; hướng C yếu ở Design |
| 18/11 | Không có module trên portal | Kết luận khiếu nại là việc nội bộ |
| 18/11 | Kết luận có đường nhanh cho ticket `unlikely` | Không bắt reviewer ký từng ticket thường, vẫn đảm bảo không ticket nào đóng mà không được đánh giá |
| 18/11 | Danh sách reviewer lưu trong KVS, không tạo Jira group | Bớt một scope quản trị và một bước có thể lỗi trên site giám khảo |
| 18/11 | Xây hệ sinh thái developer quanh một lõi dùng chung (§14) | Người dùng yêu cầu. Mọi bề mặt (app, CLI, MCP, skill, bộ đo) gọi cùng một lõi nên không có logic thứ hai phải giữ đồng bộ |
| 18/11 | Không mở REST API riêng qua web trigger | Forge không xác thực web trigger, HMAC chưa được hỗ trợ, trigger động làm mất Runs on Atlassian. Data contract, MCP và Automation đã phủ nhu cầu tích hợp |
| 18/11 | LLM là kết luận chính khi có đoạn trích hợp lệ, kèm sàn an toàn | Cách "lấy mức cao hơn" khiến bước LLM không giảm được báo nhầm (§15) |
| 18/11 | Triage trực tiếp luôn gọi LLM; Night round giữ quy tắc trước | Quy tắc một mình chỉ bắt 61,1% khiếu nại của bộ test mù. Ticket đang mở là nơi bỏ sót đắt nhất (§15 mục 9) |

## 14. Hệ sinh thái developer

### 14.1 Nguyên tắc

- **Một lõi, nhiều bề mặt.** Phân loại, đọc UDI và data contract nằm trong các package TypeScript thuần. App Forge, CLI, MCP tool, skill và bộ đo đều gọi cùng lõi đó, nên không có bản logic thứ hai phải giữ đồng bộ.
- **Chỉ xây bề mặt có người dùng thật.** Mỗi bề mặt phải chạy được, có test và nối vào lõi. Bề mặt chỉ để trưng thì không xây.
- **Giữ Runs on Atlassian.** Không backend riêng, không egress. Bề mặt nào phá điều này thì cắt.

### 14.2 Quyết định cho từng thành phần

| Thành phần | Quyết định | Hình thức | Lý do | Kế hoạch |
|---|---|---|---|---|
| SDK | Xây | `@nightround/udi`, `@nightround/contract`, `@nightround/screening`, giấy phép MIT | Lõi dùng chung cho app, CLI và bộ đo. Code đọc được, có test, chứng minh tiêu chí "genuine, non-trivial implementation" | 1 |
| CLI | Xây | `nightround udi`, `screen`, `eval`, `scan` | Chạy Night round offline trên file export của Jira hoặc Zendesk trước khi cài app. Giám khảo và khách thấy giá trị trong một phút, không cần site | 1 |
| Testing & Quality | Xây, làm điểm nhấn | Bộ test mù khóa bằng mã băm, bộ dev, lệnh `eval` có ngưỡng thoát cho CI | Số đo được in trong README và video, thay vì chỉ tuyên bố | 1 |
| API (data contract) | Xây | Ba issue property có `schemaVersion`, JSON Schema công khai, `hash` | Automation, ScriptRunner, eQMS hay BI đọc qua REST chuẩn của Jira; app không phải mở endpoint nào | 1 |
| MCP | Xây, mở rộng | `rovo:mcp` với 8 tool `GET` (§14.3) | Nhắm bonus Best MCP App | 5 |
| Agent Skills | Xây | 3 skill theo chuẩn agentskills.io; cùng một file dùng cho `rovo:skill` và cho agent bên ngoài (§14.4) | Khớp câu chữ của bonus MCP: tool có thể đi kèm "open-source skill.md files" | 5 |
| Integrations | Xây gọn | `automation:actionProvider` nếu spike S11 đạt; mẫu luật Automation | Khách tự nối Slack, Teams, email hay eQMS bằng Jira Automation có sẵn | 5 |
| Templates & Examples | Xây gọn | `examples/`: file export mẫu, mapping cho Zendesk và Freshdesk, luật Automation mẫu, cấu hình MCP client | Rút ngắn đường tới lần chạy đầu tiên | 5, 6 |
| Observability | Xây gọn | Tab "Health" trong admin page (lượt gọi LLM, lý do fallback, lượt quét, lỗi gần nhất); log có cấu trúc, không chứa dữ liệu bệnh nhân | Admin và giám khảo thấy hệ thống đang làm gì; giúp debug trên site giám khảo | 6 |
| Security & Reliability | Xây | Mô hình mối đe dọa, test prompt injection, scope tối thiểu, `forge eligibility` trong CI, chính sách dữ liệu | Khách medtech hỏi trước tiên: dữ liệu đi đâu | 1, 3, 6 |
| CI/CD | Xây | GitHub Actions: lint, build, test, eval gate, `forge lint`. Job deploy dùng `FORGE_EMAIL` và `FORGE_API_TOKEN` khi người dùng tự tạo secret | Chất lượng lặp lại được ở mỗi commit | 1, 6 |
| Documentation | Xây | README cho từng package; trang docs gồm hướng dẫn cho giám khảo, admin guide, bảng đối chiếu điều khoản, MCP và skills, data contract, CLI | Giám khảo tự làm được trong dưới 5 phút | 1, 6 |
| Demo & Showcase | Xây | Site demo Corvane, báo cáo HTML của CLI, video | Presentation chiếm 20% điểm | 4, 6 |
| REST API riêng qua web trigger | **Cắt** | | Forge không xác thực web trigger; HMAC chưa được hỗ trợ; trigger động không đủ điều kiện Runs on Atlassian. Data contract, MCP và Automation đã phủ nhu cầu | |
| MCP server riêng (stdio, npm) | **Cắt** | | Trùng `rovo:mcp`; bonus chấm `rovo:mcp` | |
| SDK client cho REST | **Cắt** | | Không có REST API riêng để bọc | |
| Tích hợp trực tiếp Slack, Teams, eQMS | **Cắt** | | Cần egress; Automation làm được việc này | |
| Publish npm, repo công khai, trang docs công khai | **Chờ người dùng đồng ý** | | Hành động công khai, không đảo ngược được hoàn toàn | 6 |

### 14.3 Tool MCP (8 action `GET`)

Bốn action ở §8, cộng thêm:

| Action | Input | Trả về |
|---|---|---|
| `screen-text` | `text` | Kết quả phân loại theo quy tắc cho một đoạn văn bản, không lưu gì. Agent bên ngoài dùng để sàng lọc email hay ghi chú cuộc gọi trước khi tạo ticket |
| `parse-udi` | `text` | UDI và số lô đọc được, kèm lỗi kiểm tra |
| `get-determination-status` | `issueKey` | Trạng thái kết luận, người quyết định, ngày, cờ "reportability assessment needed", số ngày tính từ ngày 0 |
| `list-reportability-pending` | `projectKey`, `days` | Khiếu nại có dữ kiện sự cố là YES hoặc UNKNOWN, kèm số ngày tính từ ngày 0. Chỉ liệt kê việc cần đánh giá, không kết luận về nghĩa vụ báo cáo |

Input chỉ dùng các kiểu `rovo:mcp` hỗ trợ (`string`, `integer`, `number`, `boolean`). Mọi action chạy `asUser` và lọc theo quyền xem như §8. `rovo:mcp` chỉ đưa ra tool, không có resource hay prompt; phần hướng dẫn cho agent nằm trong skill.

### 14.4 Agent Skills

Thư mục `skills/`, mỗi skill một thư mục:

- `complaint-triage`: đánh giá một ticket theo ISO 13485 §3.4 bằng `screen-text`, `parse-udi`, `get-complaint-file`. Luôn dẫn issue key và đoạn trích; không bao giờ kết luận về nghĩa vụ báo cáo.
- `night-round-review`: đọc kết quả rà soát hồi tố, ưu tiên tín hiệu tổn hại, đề xuất ticket cần mở lại. Người dùng tự bấm mở lại trong Jira.
- `lot-investigation`: gom khiếu nại theo lô, giải thích khi nào hiện cờ "Consider CAPA".

Quy tắc theo Forge và agentskills.io:

- `name` trùng tên thư mục, chỉ gồm chữ thường, số và `-`.
- `description` dài 50–1.024 ký tự; thân SKILL.md tối đa 500 dòng.
- Không có script, vì `rovo:skill` ở bản Preview chưa hỗ trợ.
- `allowed-tools` chứa mọi action khai báo trong `dependencies.tools`.

Một test trong CI kiểm tra các quy tắc trên và đối chiếu `allowed-tools` với manifest. Cùng một thư mục được dùng ở hai nơi: khai báo `rovo:skill` cho agent `complaint-auditor`, và cài vào agent bên ngoài (Claude Code hoặc client khác hỗ trợ agentskills.io), gọi tool qua MCP endpoint của app.

### 14.5 Data contract

- Ba property ở §4.1 đều có `schemaVersion: 1`.
- **Đổi version:** thêm trường tùy chọn thì giữ version. Đổi nghĩa hoặc xóa trường thì tăng version, và app đọc được cả hai version trong ít nhất một bản phát hành.
- **JSON Schema:** sinh từ zod và lưu trong `packages/contract/schema/`. Test chặn nếu schema lệch với code.
- **`hash`:** sha256 của JSON chuẩn hóa (khóa sắp xếp, bỏ giá trị `undefined`) của bản ghi kết luận. Công cụ bên ngoài dùng nó để phát hiện property bị sửa tay.

### 14.6 Cấu trúc repo

```
packages/udi, contract, screening, cli   lõi và CLI (kế hoạch 1)
apps/forge/                              app Forge (kế hoạch 3–5)
skills/                                  SKILL.md (kế hoạch 5)
examples/                                file mẫu, luật Automation, cấu hình MCP client
eval/                                    bộ test mù và bộ dev
docs/                                    spec, kế hoạch, tài liệu người dùng
```

Spike S9 kiểm tra Forge có đóng gói được package trong workspace hay không.

### 14.7 Chia kế hoạch

| Kế hoạch | Nội dung | Thời gian |
|---|---|---|
| 1 | Nền móng, lõi phân loại, UDI, data contract, CLI, bộ đo | 18–21/11, song song với spike |
| 2 | Spike S1–S11 | 18–24/11 |
| 3 | App Forge lõi: trigger phân loại, panel, kết luận, cổng chặn, lưới an toàn | 25/11–1/12 |
| 4 | Night round, Realtime, Lots, CSV, wizard, dữ liệu mẫu | 2–8/12 |
| 5 | Agent, 8 action và MCP tool, skills, Automation action, examples | 9–13/12 |
| 6 | Tab Health, docs, CI deploy, kiểm tra Runs on Atlassian, thử như giám khảo, video, bài Devpost | 9–20/12 |

Hệ sinh thái gần như không kéo dài lịch: kế hoạch 1 chính là phần `src/domain` vốn xếp ở tuần 2, nay làm sớm hơn trong lúc chờ spike, cộng thêm CLI và bộ đo.

## 15. Sửa đổi so với bản đầu (18/11)

1. **Gộp kết quả.** Bản đầu "lấy mức cao hơn của hai bước" khiến LLM không bao giờ hạ được báo động nhầm, ví dụ câu giả định "what should a nurse do if the cartridge leaks?". Bản mới: kết quả LLM dùng được là kết luận chính, kèm sàn `possible` khi có tín hiệu tổn hại hoặc khi quy tắc kết luận `likely`.
   - Đánh đổi: ticket nhắc tới tổn hại không liên quan thiết bị (nhập viện vì phẫu thuật khác, glucose cao sau bữa ăn) luôn bị gắn cờ. Trên bộ test mù, điều này tạo ít nhất khoảng 2/12 báo nhầm, sát ngưỡng 20%. Chấp nhận, vì bỏ sót một khiếu nại có tổn hại tệ hơn nhiều.
2. **How-to.** Bỏ việc trừ điểm câu hỏi hướng dẫn sử dụng, chỉ gắn cờ `howTo`. Vụ Beta Bionics chính là khiếu nại bị đóng như một câu hỏi hỗ trợ.
3. **Cắt văn bản.** Quy tắc chạy trên toàn văn bản; chỉ phần gửi LLM bị cắt ở 6.000 ký tự. Khiếu nại thường nằm ở comment cuối, ví dụ lời nhà phân phối.
4. **Phủ định.** Thêm các dạng n't và ranh giới mệnh đề. Bỏ mẫu "no alarm" trơn, vì nó gắn cờ nhầm "No alarms, everything works"; thay bằng "alarm didn't sound", "no alarm went off", "didn't alarm".
5. **Bộ đo.** CI chỉ chặn theo bộ dev; bộ test mù chỉ để báo cáo. Bộ test mù do một subagent viết từ ma trận tình huống trước khi có lexicon, rồi khóa bằng sha256 (tính trên nội dung đã đổi về LF).
6. **"Already evaluated".** Không dựa vào JQL `IS EMPTY` trên issue property, vì toán tử này không có trong tài liệu và từng có báo cáo là không chạy. Dùng bảng `determination` trong SQL.
7. **Vị trí lõi.** Chuyển từ `src/domain/` sang `packages/*` (§3.3, §14.6).
8. **Issue property.** `nightround-triage` thêm `schemaVersion`, `howTo`, `ae`, `udis[]`, `lots[]`. `nightround-determination` thêm `schemaVersion`, `path`.
9. **Triage trực tiếp luôn gọi LLM.** Trên bộ test mù, quy tắc một mình chỉ bắt 61,1% khiếu nại. Các ca bị sót kể sự việc bằng lời thường, nên ngưỡng `score < 25` loại chúng trước khi LLM kịp đọc. Bản mới có hai đường (§5.1 bước 4): trigger khi tạo ticket, nút "Re-run triage" và Resolve gate luôn gọi Haiku khi còn dưới trần; Night round giữ quy tắc trước cho rẻ. Khóa của `triage_cache` thêm `llm_policy`, để kết quả quét hàng loạt không thay cho triage trực tiếp. Lexicon cũng được mở rộng theo bộ dev2 (§11).
   - Đánh đổi: mỗi ticket mới tốn một lượt gọi LLM, và LLM có thể đẩy thêm một số ticket sang đường reviewer.
   - Lợi ích của đường triage trực tiếp không đo được offline, vì LLM chỉ chạy trong Forge. Kế hoạch 3 đo nó trên site demo.

## 16. Dữ kiện Forge đã kiểm tra (18/11)

Đọc trực tiếp trên developer.atlassian.com và agentskills.io ngày 18/11/2026. Kế hoạch 2–6 dựa vào các dữ kiện này; spike xác nhận lại những mục có trạng thái Preview.

| Chủ đề | Dữ kiện |
|---|---|
| `rovo:skill` | Preview. Khai báo `key`, `source.dir` (thư mục chứa SKILL.md), `dependencies.tools` (action cùng app). Agent chỉ dùng skill có trong thuộc tính `skills`. SKILL.md theo chuẩn agentskills.io; chưa hỗ trợ script |
| `rovo:mcp` | Preview, admin phải bật, client kết nối `https://mcp.atlassian.com/forge/<appId>` qua OAuth 2.1. Tối đa 50 tool, một module mỗi app. Chỉ có tool, không có resource hay prompt, không có annotation như `readOnlyHint` |
| Web trigger | Forge không xác thực; app tự kiểm tra. Xác thực HMAC chưa được hỗ trợ chính thức. Chỉ trigger tĩnh đủ điều kiện Runs on Atlassian |
| CI/CD | `FORGE_EMAIL` và `FORGE_API_TOKEN` thay cho `forge login`; `forge deploy --non-interactive`, `forge install --upgrade --non-interactive`. Không có ví dụ GitHub Actions chính thức |
| Kiểm thử | Không có thư viện mock chính thức. Lõi thuần TypeScript test trực tiếp; adapter Forge dùng fake tự viết. Emulator lưu trữ cục bộ mới là prototype |
| `jira:entityProperty` | `values[]` gồm `path`, `type` (`number`, `text`, `string`, `user`, `date`), `searchAlias`; tối đa 100 giá trị mỗi app. `IS EMPTY` không có trong tài liệu |
| Automation action | GA. `automation:actionProvider` liệt kê action; action có `inputs`, `outputs`, ghi được dữ liệu; tối đa 20 action mỗi app. Tài liệu chỉ nói "Jira", không nói rõ JSM |
| Runs on Atlassian | `forge eligibility` báo đủ điều kiện hay không, kèm lý do |
| Forge Realtime | GA. Backend `publish` / `publishGlobal`; frontend `realtime.subscribe` / `subscribeGlobal`. Consumer và trigger phải dùng bản Global. 50 thao tác mỗi giây mỗi lượt cài, payload tối đa 1 MB |
| Custom UI | Một resource có tối đa 50 entry HTML (đặt phẳng trong thư mục build), module trỏ `resource: app/<entry>`. Tối đa 50 resource mỗi app |
