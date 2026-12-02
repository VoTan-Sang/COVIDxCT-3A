const $ = (id) => document.getElementById(id);
const number = new Intl.NumberFormat("vi-VN", {maximumFractionDigits: 1, minimumFractionDigits: 1});
const percent = (value) => number.format(value * 100) + "%";
const labels = [
  {code: "Normal", label: "Bình thường"},
  {code: "Pneumonia", label: "Viêm phổi"},
  {code: "COVID-19", label: "COVID-19"},
];
const countFormat = new Intl.NumberFormat("vi-VN");
const names = {
  hist_gradient_boosting: "Histogram Gradient Boosting",
  logistic_regression: "Logistic Regression",
  svm_linear: "SVM tuyến tính",
  ann_mlp: "ANN (MLP)",
  random_forest: "Random Forest",
  gaussian_nb: "Gaussian Naive Bayes",
  decision_tree: "Decision Tree",
};
const maxBytes = 10 * 1024 * 1024;
// Interface rule for comparing model scores, measured on the 0–100 scale.
const closeScoreGap = 0.05;
const smallViewer = window.matchMedia("(max-width: 510px)");
const batch = [];
let selectedEntry;
let preview;
let previewFile;
let previousSampleId;
let busy = false;
let evaluationLoaded = false;
let evaluationLoading = false;

async function readResponse(url, options, timeoutMs, timeoutMessage, read) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {...options, signal: controller.signal});
    return await read(response);
  } catch (error) {
    if (controller.signal.aborted) throw new Error(timeoutMessage);
    if (error instanceof TypeError) {
      throw new Error("Không kết nối được với máy chủ CT Studio. Kiểm tra cửa sổ đang chạy python web/app.py.");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function readJson(response) {
  if (!response.headers.get("Content-Type")?.includes("application/json")) {
    throw new Error("Trang hiện tại không kết nối với API CT Studio. Hãy mở http://127.0.0.1:8000.");
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.detail || "Máy chủ CT Studio không xử lý được yêu cầu.");
  return data;
}

function makeEntry(file, label, reference) {
  return {file, label, reference, state: "pending", view: "original"};
}

function setStatus(text, state = "") {
  $("status").textContent = text;
  $("status").dataset.state = state;
}

function showError(message = "", target = "error") {
  $(target).textContent = message;
  $(target).hidden = !message;
}

function setBusy(isBusy) {
  busy = isBusy;
  const queued = batch.some((entry) => entry.state !== "done");
  $("analyze").disabled = busy || !queued;
  $("pick").disabled = busy;
  $("sample").disabled = busy;
  $("clear-batch").disabled = busy;
  $("analyze-label").textContent = batch.length > 1 ? "Phân tích tất cả" : "Phân tích ảnh";
}

function drawScores(scores, predicted) {
  $("score-list").replaceChildren(...labels.map(({code, label}) => {
    const score = scores?.find((entry) => entry.code === code)?.score;
    const item = document.createElement("div");
    const meta = document.createElement("div");
    meta.className = "score-meta";
    const name = document.createElement("span");
    name.textContent = label;
    const value = document.createElement("strong");
    value.textContent = score == null ? "—" : percent(score);
    meta.append(name, value);
    const track = document.createElement("span");
    track.className = "score-track";
    track.setAttribute("aria-hidden", "true");
    const fill = document.createElement("span");
    fill.className = predicted === code ? "score-fill top-score" : "score-fill";
    fill.style.width = (score ?? 0) * 100 + "%";
    track.append(fill);
    item.append(meta, track);
    return item;
  }));
}

function closeScores(result) {
  if (!result) return;
  const top = [...result.scores].sort((first, second) => second.score - first.score).slice(0, 2);
  if (top.length === 2 && top[0].score - top[1].score <= closeScoreGap + Number.EPSILON) return top;
}

function sampleReference(entry) {
  if (entry?.result) return labels.find(({code}) => code === entry.reference);
}

function showView(mode) {
  const entry = selectedEntry;
  const result = entry?.result;
  const hasMap = Boolean(result?.heatmap);
  const comparison = hasMap && mode === "compare" && !smallViewer.matches;
  const heatmap = hasMap && (mode === "heatmap" || (mode === "compare" && !comparison));
  $("viewer").classList.toggle("comparing", comparison);
  $("ct-pane-label").hidden = !comparison;
  $("map-pane").hidden = !comparison;
  if (comparison) {
    $("map-slice").src = result.heatmap;
  } else {
    $("map-slice").removeAttribute("src");
  }
  const fileToPreview = result ? undefined : entry?.file;
  if (previewFile !== fileToPreview) {
    if (preview) URL.revokeObjectURL(preview);
    preview = fileToPreview ? URL.createObjectURL(fileToPreview) : undefined;
    previewFile = fileToPreview;
  }
  const source = heatmap ? result.heatmap : (result?.image ?? preview);
  $("original").setAttribute("aria-pressed", String(!heatmap && !comparison));
  $("overlay").setAttribute("aria-pressed", String(heatmap));
  $("compare").setAttribute("aria-pressed", String(comparison));
  $("overlay").disabled = !hasMap;
  $("compare").disabled = !hasMap;
  $("slice").hidden = !source;
  $("no-image").hidden = Boolean(source);
  if (source) $("slice").src = source;
  else $("slice").removeAttribute("src");
  $("slice").alt = heatmap ? "Bản đồ vùng ảnh làm giảm điểm dự đoán khi che mờ" : "Lát cắt CT ngực đang được phân tích";
  $("viewer-caption").hidden = comparison;
  $("viewer-caption").textContent = heatmap ? "Vùng ảnh ảnh hưởng đến dự đoán" :
    (result ? "Vùng trung tâm 224 × 224 mô hình đọc" : "Xem trước ảnh đầu vào");
}

function chooseView(mode) {
  if (selectedEntry) selectedEntry.view = mode;
  showView(mode);
}

function setRegionExpanded(expanded) {
  const toggle = $("region-toggle");
  toggle.setAttribute("aria-expanded", String(expanded));
  toggle.textContent = expanded ? "Ẩn cách kiểm tra" : "Xem cách kiểm tra";
  $("region-panel").hidden = !expanded;
}

function renderActive() {
  const entry = selectedEntry;
  const result = entry?.result;
  const score = result?.scores.find((item) => item.code === result.code)?.score;
  const fileLabel = entry?.label ?? "Chưa chọn ảnh";
  $("file-label").textContent = fileLabel;
  $("file-label").title = fileLabel;
  $("viewer").setAttribute("aria-busy", String(entry?.state === "working"));
  $("prediction-label").textContent = result?.label ?? "Chưa phân tích";
  $("prediction-detail").textContent = score !== undefined ? `Điểm mô hình cho lớp dự đoán là ${percent(score)}.` :
    (entry ? "Kết quả sẽ hiện ở đây sau khi ảnh được phân tích." : "Chọn ảnh CT để bắt đầu.");
  const close = closeScores(result);
  $("close-prediction").hidden = !close;
  if (close) {
    const scores = close.map(({code, score}) => `${labels.find((item) => item.code === code).label} (${percent(score)})`);
    $("close-detail").textContent = scores.join(" và ") + ".";
  }
  $("insight-text").textContent = "Sau khi phân tích, mở Bản đồ để xem những vùng ảnh có ảnh hưởng đến điểm của lớp dự đoán.";
  const region = result?.strongest_region;
  $("region-evidence").hidden = !region;
  if (!region) setRegionExpanded(false);
  if (region) {
    $("insight-text").textContent = `Khung trắng trên bản đồ đánh dấu vùng khiến điểm của nhãn ${result.label} giảm nhiều nhất khi làm mờ.`;
    $("region-before").textContent = percent(score);
    $("region-after").textContent = percent(region.score_after);
    $("region-drop").textContent = percent(result.peak_drop);
  } else if (result) {
    $("insight-text").textContent = result.heatmap
      ? "Vùng màu cam trên bản đồ cho thấy những nơi điểm dự đoán giảm khi làm mờ."
      : "Khi thử làm mờ từng vùng ảnh, điểm của nhãn dự đoán chỉ giảm rất ít.";
  }
  $("legend").hidden = !result?.heatmap;
  drawScores(result?.scores, result?.code);
  showView(entry?.view);
  showError(entry?.error);
  const status = {done: "Hoàn tất", working: "Đang xử lý", error: "Có lỗi", pending: "Sẵn sàng"};
  setStatus(entry ? status[entry.state] : "Chưa chọn ảnh", entry?.state);
}

function matchesFilter(entry, filter) {
  if (filter === "close") return Boolean(closeScores(entry.result));
  if (filter === "mismatch") {
    const reference = sampleReference(entry);
    return Boolean(reference && reference.code !== entry.result.code);
  }
  return filter === "all" || entry.state === filter || entry.result?.code === filter;
}

function renderQueue() {
  const results = batch.filter((entry) => entry.state === "done");
  const completed = results.length;
  const failed = batch.filter((entry) => entry.state === "error").length;
  const processed = completed + failed;
  $("batch-progress").textContent = batch.length
    ? `${processed}/${batch.length} ảnh đã xử lý${failed ? ` · ${failed} ảnh lỗi` : ""}`
    : "Chưa có ảnh";
  $("clear-batch").hidden = !batch.length;
  $("queue-tools").hidden = !batch.length;
  for (const {code} of labels) {
    const count = results.filter((entry) => entry.result.code === code).length;
    $("batch-count-" + code.toLowerCase()).textContent = countFormat.format(count);
  }
  $("export-csv").disabled = !processed;
  const filter = $("batch-filter").value || "all";
  $("filter-empty").hidden = !batch.length || batch.some((entry) => matchesFilter(entry, filter));
  const status = {pending: "Đang chờ", working: "Đang xử lý", error: "Có lỗi"};
  for (const entry of batch) {
    if (!entry.row) {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "batch-file";
      const filename = document.createElement("span");
      filename.className = "batch-filename";
      filename.textContent = entry.label;
      filename.title = entry.label;
      const stateLabel = document.createElement("span");
      stateLabel.className = "batch-state";
      const note = document.createElement("span");
      note.className = "batch-note";
      note.hidden = true;
      button.append(filename, stateLabel, note);
      item.append(button);
      $("batch-list").append(item);
      button.addEventListener("click", () => {
        selectedEntry = entry;
        renderQueue();
        renderActive();
      });
      entry.row = button;
      entry.listItem = item;
      entry.stateLabel = stateLabel;
      entry.note = note;
    }
    entry.listItem.hidden = !matchesFilter(entry, filter);
    entry.row.setAttribute("aria-current", String(entry === selectedEntry));
    entry.stateLabel.dataset.state = entry.state;
    entry.stateLabel.textContent = entry.result?.label ?? status[entry.state];
    const notes = [];
    if (matchesFilter(entry, "close")) notes.push("Điểm sát nhau");
    if (matchesFilter(entry, "mismatch")) notes.push("Khác nhãn gốc");
    entry.note.textContent = notes.join(" · ");
    entry.note.hidden = !notes.length;
  }
}

function addEntries(entries, selectNew = false) {
  for (const entry of entries) batch.push(entry);
  if (selectNew || !selectedEntry) selectedEntry = entries[0];
  renderQueue();
  renderActive();
}

async function useSample() {
  if (busy) return;
  setBusy(true);
  showError("", "upload-error");
  try {
    const params = new URLSearchParams({shuffle: "true"});
    if (previousSampleId !== undefined) params.set("previous", previousSampleId);
    const {file, id, reference} = await readResponse("/api/sample?" + params, {}, 10000,
      "Tải ảnh mẫu quá thời gian chờ. Bạn có thể bấm thử lại.", async (response) => {
        if (!response.ok && response.headers.get("Content-Type")?.includes("application/json")) {
          await readJson(response);
        }
        if (!response.ok || !response.headers.get("Content-Type")?.startsWith("image/")) {
          throw new Error("Không tải được ảnh mẫu. Hãy kiểm tra máy chủ hoặc chọn ảnh trên máy.");
        }
        return {file: await response.blob(), id: response.headers.get("X-Sample-Id"),
          reference: response.headers.get("X-Sample-Label")};
      });
    previousSampleId = id ?? undefined;
    const filename = previousSampleId === undefined ? "Ảnh mẫu COVIDx CT-3A" : `Ảnh mẫu COVIDx CT-3A · ${Number(previousSampleId) + 1}`;
    addEntries([makeEntry(file, filename, reference)], true);
  } catch (error) {
    showError(error.message, "upload-error");
  } finally {
    setBusy(false);
  }
}

function useUploads(fileList) {
  if (!fileList.length || busy) return;
  const files = Array.from(fileList);
  const validFiles = files.filter((file) => file.size > 0 && file.size <= maxBytes && /\.(png|jpe?g)$/i.test(file.name));
  const rejected = files.length - validFiles.length;
  showError(rejected ? `Bỏ qua ${rejected} tệp. Hãy chọn ảnh PNG hoặc JPEG dung lượng tối đa 10 MB mỗi ảnh.` : "", "upload-error");
  if (!validFiles.length) return;
  addEntries(validFiles.map((file) => makeEntry(file, file.name)));
  setBusy(false);
}

function renderEntry(entry) {
  renderQueue();
  if (entry === selectedEntry) renderActive();
}

async function analyzeEntry(entry) {
  entry.state = "working";
  entry.result = undefined;
  entry.error = undefined;
  entry.view = "original";
  renderEntry(entry);
  try {
    const data = await readResponse("/api/analyze", {
      method: "POST",
      body: entry.file,
      headers: {"Content-Type": entry.file.type || "application/octet-stream"},
    }, 180000, "Ảnh này đã quá thời gian chờ phân tích. Kiểm tra máy chủ rồi thử lại.", readJson);
    entry.result = data;
    entry.view = data.heatmap ? "heatmap" : "original";
    entry.state = "done";
  } catch (error) {
    entry.state = "error";
    entry.error = error.message;
  }
  renderEntry(entry);
}

async function analyze() {
  if (busy) return;
  const entries = batch.filter((entry) => entry.state !== "done");
  if (!entries.length) return;
  selectedEntry = entries[0];
  showError("", "upload-error");
  setBusy(true);
  $("analyze-label").textContent = "Đang phân tích…";
  try {
    for (const entry of entries) await analyzeEntry(entry);
  } finally {
    setBusy(false);
  }
}

async function checkConnection() {
  try {
    await readResponse("/api/project", {}, 10000,
      "Máy chủ CT Studio phản hồi quá chậm.", readJson);
  } catch (error) {
    $("connection-detail").textContent = error.message + " ";
    $("connection-note").hidden = false;
  }
}

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

function exportResults() {
  const processed = batch.filter((entry) => entry.state === "done" || entry.state === "error");
  if (!processed.length) return;
  const rows = [["Tên ảnh", "Trạng thái", "Nhãn dự đoán", ...labels.map((item) => "Điểm " + item.label),
    "Nhãn bộ dữ liệu", "Lỗi"]];
  for (const entry of processed) {
    rows.push([entry.label, entry.state === "done" ? "Hoàn tất" : "Có lỗi", entry.result?.label,
      ...labels.map(({code}) => {
        const score = entry.result?.scores.find((item) => item.code === code)?.score;
        return score === undefined ? "" : percent(score);
      }),
      sampleReference(entry)?.label, entry.error]);
  }
  const csv = "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], {type: "text/csv;charset=utf-8"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = "ct-studio-ket-qua.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function tableRow(heading, values, rowClass, correctColumn = -1) {
  const row = document.createElement("tr");
  if (rowClass) row.className = rowClass;
  const title = document.createElement("th");
  title.scope = "row";
  title.textContent = heading;
  row.append(title);
  values.forEach((value, index) => {
    const cell = document.createElement("td");
    if (index === correctColumn) cell.className = "correct-cell";
    cell.textContent = value;
    row.append(cell);
  });
  return row;
}

async function loadEvaluation() {
  if (evaluationLoaded || evaluationLoading) return;
  evaluationLoading = true;
  $("evaluation-status").textContent = "Đang đọc kết quả đánh giá…";
  try {
    const report = await readResponse("/api/evaluation", {}, 10000,
      "Tải kết quả đánh giá quá thời gian chờ.", readJson);
    const selected = report.models.find((entry) => entry.model === report.selected);
    const leader = report.models.reduce((best, entry) => entry.test.macro_f1 > best.test.macro_f1 ? entry : best);
    const selectionText = `Mô hình demo là ${names[selected.model] ?? selected.model}, được chọn theo macro-F1 validation ${percent(selected.validation.macro_f1)}.`;
    $("selection-summary").textContent = leader.model === selected.model ? selectionText :
      selectionText + ` Trên test, ${names[leader.model] ?? leader.model} có macro-F1 cao nhất (${percent(leader.test.macro_f1)}).`;
    $("comparison-rows").replaceChildren(...report.models.map((entry) => {
      const isSelected = entry.model === report.selected;
      const name = names[entry.model] ?? entry.model;
      return tableRow(isSelected ? name + " · Mô hình demo" : name, [
        percent(entry.validation.macro_f1), percent(entry.validation.accuracy),
        percent(entry.test.macro_f1), percent(entry.test.accuracy),
      ], isSelected ? "selected-model" : "");
    }));
    $("matrix-rows").replaceChildren(...report.confusion_matrix.map((values, index) =>
      tableRow(report.per_class[index].label, values.map((value) => countFormat.format(value)), "", index)));
    $("class-rows").replaceChildren(...report.per_class.map((entry) => tableRow(entry.label, [
      percent(entry.precision), percent(entry.recall), percent(entry["f1-score"]), countFormat.format(entry.support),
    ])));
    $("evaluation-status").hidden = true;
    $("evaluation-comparison").hidden = false;
    $("evaluation-breakdown").hidden = false;
    evaluationLoaded = true;
  } catch (error) {
    $("evaluation-status").textContent = error.message + " Bấm lại Đánh giá mô hình để thử lại.";
  } finally {
    evaluationLoading = false;
  }
}

function showPage(evaluation) {
  $("analysis-page").hidden = evaluation;
  $("evaluation-page").hidden = !evaluation;
  $("nav-evaluation").setAttribute("aria-pressed", String(evaluation));
  $("nav-analysis").setAttribute("aria-pressed", String(!evaluation));
  if (evaluation) return loadEvaluation();
}

$("nav-analysis").addEventListener("click", () => showPage(false));
$("nav-evaluation").addEventListener("click", () => showPage(true));
$("pick").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", (event) => {
  useUploads(event.target.files);
  event.target.value = "";
});
$("batch-filter").addEventListener("change", (event) => {
  const filter = event.target.value;
  if (selectedEntry && !matchesFilter(selectedEntry, filter)) {
    selectedEntry = batch.find((entry) => matchesFilter(entry, filter)) ?? selectedEntry;
  }
  renderQueue();
  renderActive();
});
$("export-csv").addEventListener("click", exportResults);
$("clear-batch").addEventListener("click", () => {
  if (busy) return;
  batch.length = 0;
  selectedEntry = undefined;
  $("batch-filter").value = "all";
  $("batch-list").replaceChildren();
  showError("", "upload-error");
  renderQueue();
  renderActive();
  setBusy(false);
});
$("sample").addEventListener("click", useSample);
$("analyze").addEventListener("click", analyze);
$("region-toggle").addEventListener("click", () => {
  setRegionExpanded($("region-panel").hidden);
});
$("original").addEventListener("click", () => chooseView("original"));
$("overlay").addEventListener("click", () => chooseView("heatmap"));
$("compare").addEventListener("click", () => chooseView("compare"));
smallViewer.addEventListener("change", () => showView(selectedEntry?.view));
for (const type of ["dragenter", "dragover", "dragleave", "drop"]) {
  $("drop-zone").addEventListener(type, (event) => {
    event.preventDefault();
    $("drop-zone").classList.toggle("dragover", !busy && (type === "dragenter" || type === "dragover"));
    if (type === "drop") useUploads(event.dataTransfer.files);
  });
}
renderActive();
$("connection-note").hidden = true;
checkConnection();
