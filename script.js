function driveImg(s, size = 800) {
  const m = String(s || "").match(/[-\w]{25,}/);
  return m ? `https://lh3.googleusercontent.com/d/${m[0]}=w${size}` : "";
}

// =========================================================
// ⚙️ ตั้งค่า (ใช้ Web App URL ตัวเดิมของคุณ)
// =========================================================
const GAS_WEB_APP_URL = "https://script.google.com/macros/s/AKfycbx5ClqNXVcOa3QWONcO-OLp6wWSiYorfIIE5FQ1NV6MKL3OUumfjPDslNH1JR-wuZI/exec";

const MAP_CENTER = [99.64147, 13.960325];
const MAP_START_ZOOM = 16;
const MAP_MIN_ZOOM = 1;
const MAP_MAX_ZOOM = 20;
const PIN_COLORS = { good: "#2e8b57", fair: "#e0a020", bad: "#d9534f", pending: "#6c757d" };

let trees = [];
let dataLoaded = false;

/* ===== สูตรคำนวณของระบบ ===== */
const dbh  = g => g / Math.PI;
const bio  = (g,h) => 0.0509 * 0.6 * Math.pow(dbh(g),2) * h;
const co2  = (g,h) => bio(g,h) * 0.47 * 3.67;
const HEALTH_TH = {good:"สมบูรณ์ดี", fair:"ต้องเฝ้าระวัง", bad:"ต้องดูแลด่วน", pending:"รอทีมรุกขกรประเมิน"};
const ICONS = {"ไม้ยืนต้น":"🌳","ไม้ดอก":"🌸","ไม้ผล":"🍎","ไม้พุ่ม":"🌿","รอระบุประเภท":"🌱"};

const hasPos = t => Number.isFinite(t.lat) && Number.isFinite(t.lng);
const toNum = v => {
  const n = parseFloat(String(v ?? "").trim().replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
};
const esc = s => String(s ?? "").replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function refresh() {
  renderStats();
  renderTrees();
  renderDash();
  renderMap();
}

/* ===== 🔄 โหลดข้อมูลจาก Google Apps Script ===== */
function loadTreeData() {
  fetch(GAS_WEB_APP_URL)
    .then(res => res.json())
    .then(res => {
      if (res.status === "success" && Array.isArray(res.data)) {
        trees = res.data.map((item, index) => {
          const isVerified = item.status === "Verified";
          let healthKey = "pending";
          if (isVerified) {
            healthKey = "good";
            const hValue = item.treeHealth || "";
            if (hValue.includes("เฝ้าระวัง")) healthKey = "fair";
            if (hValue.includes("ด่วน") || hValue.includes("ผุ")) healthKey = "bad";
          }

          const treeType = item.treeType || "รอระบุประเภท";
          const lat = toNum(item.latitude);
          const lng = toNum(item.longitude);
          const validPos = Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

          const photoList = Array.isArray(item.rawImageUrls) && item.rawImageUrls.length > 0
            ? item.rawImageUrls
            : (item.rawImageUrl ? [item.rawImageUrl] : (item.imageUrl ? [item.imageUrl] : []));

          return {
            rowNumber: item.rowNumber,
            code: `TMR-${String(index + 1).padStart(3, "0")}`,
            name: item.treeName || "ไม่ทราบชื่อ",
            sci: item.scienceName || (isVerified ? "-" : "รอผู้เชี่ยวชาญระบุ"),
            type: treeType,
            zone: item.locationFound || "ไม่ระบุบริเวณ",
            height: parseFloat(item.approxHeight || 0),
            girth: parseFloat(item.girthSize || 0),
            health: healthKey,
            surveyor: item.coordinator || "ไม่ระบุนาม",
            note: item.note || "-",
            photo: photoList[0] || "",
            photos: photoList,
            status: item.status || "Pending",
            verifiedBy: item.verifiedBy || "",
            icon: ICONS[treeType] || "🌱",
            lat: validPos ? lat : NaN,
            lng: validPos ? lng : NaN
          };
        });
        dataLoaded = true;
        refresh();
      }
    })
    .catch(error => {
      console.error("โหลดข้อมูลไม่สำเร็จ:", error);
      const info = document.getElementById("mapInfo");
      if (info) info.textContent = "⚠️ โหลดข้อมูลไม่สำเร็จ ลองรีเฟรชหน้าเว็บ";
    });
}

/* ===== สถิติ Hero ===== */
function renderStats(){
  const total = trees.length;
  const species = new Set(trees.filter(t=>t.name!=="ไม่ทราบชื่อ").map(t=>t.name)).size;
  const carbon = trees.reduce((s,t)=>s+co2(t.girth,t.height),0);
  const verifiedTrees = trees.filter(t=>t.status==="Verified");
  const good = verifiedTrees.filter(t=>t.health==="good").length;

  animate(document.getElementById("stTotal"), total);
  animate(document.getElementById("stSpecies"), species);
  animate(document.getElementById("stCarbon"), Math.round(carbon));

  const healthEl = document.getElementById("stHealth");
  if(healthEl) healthEl.textContent = (verifiedTrees.length ? Math.round(good/verifiedTrees.length*100) : 0) + "%";
}

function animate(el,target){
  if (!el) return;
  clearInterval(el._timer);
  let n=0, step=Math.max(1,Math.ceil(target/30));
  if (target === 0) { el.textContent = "0"; return; }
  el._timer=setInterval(()=>{ n+=step; if(n>=target){n=target;clearInterval(el._timer);} el.textContent=n.toLocaleString();},30);
}

/* ===== ตัวกรอง ===== */
function getFilteredTrees(){
  const q  = (document.getElementById("searchBox")?.value || "").trim().toLowerCase();
  const ty = document.getElementById("filterType")?.value || "";
  const he = document.getElementById("filterHealth")?.value || "";
  return trees.filter(t=>{
    const hit = (t.name+t.sci+t.code+t.zone).toLowerCase().includes(q);
    return hit && (!ty || t.type===ty) && (!he || t.health===he);
  });
}

/* ===== การ์ดฐานข้อมูล ===== */
function renderTrees(){
  const grid = document.getElementById("treeGrid");
  if (!grid) return;
  const list = getFilteredTrees();

  document.getElementById("resultInfo").textContent = `พบข้อมูล ${list.length} ต้น จากทั้งหมด ${trees.length} ต้น`;
  grid.innerHTML = list.length ? list.map(t=>`
    <article class="tree-card" data-code="${t.code}">
      <div class="tc-top">
        <span class="code">${t.code}</span>
        ${t.photos.length > 1 ? `<span style="position:absolute;bottom:8px;right:8px;background:rgba(0,0,0,0.6);color:#fff;font-size:.7rem;padding:2px 7px;border-radius:10px;z-index:2">📷 ${t.photos.length} รูป</span>` : ""}
        ${t.status !== "Verified" ? `<span style="position:absolute;top:10px;right:10px;background:#e0a020;color:#fff;font-size:.7rem;padding:3px 8px;border-radius:12px;z-index:2">⏳ รอตรวจสอบ</span>` : ""}
        ${driveImg(t.photo,400)
          ? `<img src="${driveImg(t.photo,400)}" alt="" loading="lazy" onerror="this.remove()">`
          : t.icon}
      </div>
      <div class="tc-body">
        <h4>${esc(t.name)}</h4>
        <p class="sci">${esc(t.sci)}</p>
        <div class="meta"><span>📍 ${esc(t.zone)}</span><span>↕ ${t.height} ม.</span></div>
        <div class="meta"><span>🌲 ${esc(t.type)}</span><span>⌀ ${dbh(t.girth).toFixed(1)} ซม.</span></div>
        <span class="badge ${t.health}" style="${t.health==='pending'?'background:#6c757d':''}">${HEALTH_TH[t.health]}</span>
      </div>
    </article>`).join("") : `<p style="grid-column:1/-1;text-align:center;color:#889;padding:40px 0">😢 ไม่พบข้อมูล</p>`;

  grid.querySelectorAll(".tree-card").forEach(c=> c.onclick = ()=> openModal(c.dataset.code));
}

/* ===== Modal หน้าข้อมูลต้นไม้ (แสดงครบทั้ง 1-3 รูป) ===== */
function openModal(code){
  const t = trees.find(x=>x.code===code); if(!t) return;
  const photosHtml = t.photos.length > 0
    ? t.photos.map(url => `<img class="modal-photo" src="${driveImg(url)}" alt="" style="margin-bottom:10px" onerror="this.remove()">`).join("")
    : `<div style="font-size:3rem;text-align:center">${t.icon}</div>`;

  document.getElementById("modalBody").innerHTML = `
    ${photosHtml}
    <h3 style="text-align:center">${esc(t.name)}</h3>
    <p style="text-align:center;font-style:italic;color:#889;margin-bottom:14px">${esc(t.sci)}</p>
    <div style="text-align:center;margin-bottom:14px">
      ${t.status === "Verified" 
        ? `<span style="background:#e8f5e9;color:#1b5e20;padding:4px 12px;border-radius:20px;font-size:.82rem;font-weight:600">✅ ยืนยันข้อมูลโดย: ${esc(t.verifiedBy || "ทีมรุกขกร")}</span>`
        : `<span style="background:#fff3cd;color:#856404;padding:4px 12px;border-radius:20px;font-size:.82rem;font-weight:600">⏳ อยู่ระหว่างรอทีมรุกขกรตรวจสอบข้อมูลเชิงลึก</span>`}
    </div>
    <div class="info-line"><span>รหัสต้นไม้</span><b>${t.code}</b></div>
    <div class="info-line"><span>ประเภท</span><b>${esc(t.type)}</b></div>
    <div class="info-line"><span>บริเวณ</span><b>${esc(t.zone)}</b></div>
    <div class="info-line"><span>ความสูง</span><b>${t.height} เมตร</b></div>
    <div class="info-line"><span>เส้นรอบวง</span><b>${t.girth} ซม.</b></div>
    <div class="info-line"><span>DBH</span><b>${dbh(t.girth).toFixed(1)} ซม.</b></div>
    <div class="info-line"><span>CO₂ ที่กักเก็บ</span><b>${co2(t.girth,t.height).toFixed(1)} กก.</b></div>
    <div class="info-line"><span>สุขภาพ</span><b class="badge ${t.health}" style="margin:0;${t.health==='pending'?'background:#6c757d':''}">${HEALTH_TH[t.health]}</b></div>
    <div class="info-line"><span>ผู้สำรวจ</span><b>${esc(t.surveyor)}</b></div>
    <div class="info-line"><span>พิกัด</span><b>${hasPos(t) ? `${t.lat.toFixed(6)}, ${t.lng.toFixed(6)}` : "ยังไม่ได้ปักหมุด"}</b></div>
    <p style="margin-top:14px;font-size:.88rem;color:#556">📝 <b>บันทึกจากผู้เชี่ยวชาญ:</b> ${esc(t.note)}</p>
    <div class="map-actions">
      <a class="map-btn" style="background:#1b5e3f" href="report.html?tree=${t.code}" target="_blank">📄 ใบรายงาน (PDF)</a>
      ${hasPos(t) ? `<button type="button" class="map-btn" onclick="showOnMap('${t.code}')">📍 ดูบนแผนที่</button>` : ""}
    </div>`;
  document.getElementById("modal").classList.add("show");
}
document.getElementById("modalClose").onclick = ()=> document.getElementById("modal").classList.remove("show");
document.getElementById("modal").onclick = e=>{ if(e.target.id==="modal") e.currentTarget.classList.remove("show"); };

/* ===== Dashboard ===== */
function renderDash(){
  const chartZone = document.getElementById("chartZone"); if (!chartZone) return;
  const zones = {}; trees.forEach(t => zones[t.zone] = (zones[t.zone]||0)+1);
  const max = Math.max(1, ...Object.values(zones));
  chartZone.innerHTML = Object.entries(zones).map(([z,n])=>`
    <div class="bar-row"><div style="display:flex;justify-content:space-between"><span>${esc(z)}</span><b>${n} ต้น</b></div>
    <div class="bar-track"><div class="bar-fill" style="width:${n/max*100}%"></div></div></div>`).join("");

  document.getElementById("chartHealth").innerHTML = ["good","fair","bad","pending"].map(h=>{
    const n = trees.filter(t=>t.health===h).length; const pct = trees.length ? (n/trees.length*100) : 0;
    return `<div class="bar-row"><div style="display:flex;justify-content:space-between"><span>${HEALTH_TH[h]}</span><b>${n} ต้น (${pct.toFixed(0)}%)</b></div>
    <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${PIN_COLORS[h]}"></div></div></div>`; }).join("");
}

// =========================================================
// 🧮 ส่วนที่ 2: คำนวณเรียลไทม์ และพรีวิวรูปภาพ (1-3 รูป)
// =========================================================
const form = document.getElementById("treeForm");
const fileInput = document.getElementById("fileInput");
const uploadBox = document.getElementById("uploadBox");
let selectedFiles = [];

function resetCalc(){
  document.getElementById("cDbh").textContent = "– ซม.";
  document.getElementById("cBio").textContent = "– กก.";
  document.getElementById("cCo2").textContent = "– กก.";
}

if (form) {
  form.addEventListener("input", ()=>{
    const g = +form.girth.value, h = +form.height.value;
    if(g>0 && h>0){
      document.getElementById("cDbh").textContent = dbh(g).toFixed(1)+" ซม.";
      document.getElementById("cBio").textContent = bio(g,h).toFixed(1)+" กก.";
      document.getElementById("cCo2").textContent = co2(g,h).toFixed(1)+" กก.";
    } else resetCalc();
  });
  form.addEventListener("reset", ()=> setTimeout(()=>{
    clearSelectedImage(); resetCalc(); clearPicked();
  }, 0));
}

uploadBox?.addEventListener("click", (e) => {
  e.preventDefault();
  if (fileInput) {
    fileInput.setAttribute("multiple", "multiple");
    fileInput.click();
  }
});

fileInput?.addEventListener("change", () => {
  if (!fileInput.files || fileInput.files.length === 0) return;

  const newFiles = Array.from(fileInput.files);
  if (selectedFiles.length + newFiles.length > 3) {
    alert("⚠️ อัปโหลดรูปภาพได้สูงสุดไม่เกิน 3 รูปครับ");
    fileInput.value = "";
    return;
  }

  selectedFiles = selectedFiles.concat(newFiles);
  fileInput.value = "";
  renderPreviews();
});

function renderPreviews() {
  const previewContainer = document.getElementById("previewContainer");
  if (!previewContainer) return;
  previewContainer.innerHTML = "";

  selectedFiles.forEach((file, idx) => {
    const reader = new FileReader();
    reader.onload = function(e) {
      const div = document.createElement("div");
      div.className = "preview-item";
      div.innerHTML = `
        <img src="${e.target.result}" alt="Preview ${idx + 1}">
        <button type="button" onclick="removeSelectedImage(${idx})">✕</button>
      `;
      previewContainer.appendChild(div);
    };
    reader.readAsDataURL(file);
  });

  if (selectedFiles.length > 0) {
    const info = document.createElement("div");
    info.style.cssText = "width:100%; font-size:0.82rem; color:#2e8b57; font-weight:600; margin-top:4px;";
    info.textContent = `📸 เลือกแล้ว ${selectedFiles.length}/3 รูป ${selectedFiles.length < 3 ? "(กดกล่องด้านบนเพื่อเพิ่มรูปได้อีก)" : "(ครบจำนวนสูงสุดแล้ว)"}`;
    previewContainer.appendChild(info);
  }
}

function removeSelectedImage(index) {
  selectedFiles.splice(index, 1);
  renderPreviews();
}

function clearSelectedImage() {
  selectedFiles = [];
  if(fileInput) fileInput.value = "";
  const previewContainer = document.getElementById("previewContainer");
  if(previewContainer) previewContainer.innerHTML = "";
}

function compressImage(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target.result;
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const MAX_WIDTH = 1000;
        let width = img.width, height = img.height;
        if (width > MAX_WIDTH) { height *= MAX_WIDTH / width; width = MAX_WIDTH; }
        canvas.width = width; canvas.height = height;
        canvas.getContext("2d").drawImage(img, 0, 0, width, height);
        resolve({
          base64: canvas.toDataURL("image/jpeg", 0.75).split(",")[1],
          type: "image/jpeg"
        });
      };
    };
  });
}

// =========================================================
// 💾 ส่วนที่ 3: บันทึกข้อมูลสำหรับคนทั่วไป (ส่งรูป 1-3 รูป)
// =========================================================
form?.addEventListener("submit", async function(e) {
  e.preventDefault();

  const submitBtn = form.querySelector('button[type="submit"]');
  const oldText = submitBtn.innerHTML;
  const f = new FormData(form);

  if (!f.get("lat") || !f.get("lng")) {
    alert("📍 กรุณาปักหมุดตำแหน่งต้นไม้บนแผนที่ก่อนบันทึก");
    document.getElementById("pickMap")?.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  if (selectedFiles.length === 0) {
    alert("❌ กรุณาเลือกรูปภาพต้นไม้อย่างน้อย 1 รูป (สูงสุด 3 รูป)");
    return;
  }

  submitBtn.disabled = true;
  submitBtn.innerHTML = `⏳ กำลังอัปโหลดรูป (${selectedFiles.length} รูป)...`;

  try {
    const imagesPayload = await Promise.all(selectedFiles.map(file => compressImage(file)));
    const dbhText = document.getElementById("cDbh").textContent.replace(" ซม.", "").trim();
    const co2Text = document.getElementById("cCo2").textContent.replace(" กก.", "").trim();
    const isUnknownName = document.getElementById("unknownNameChk")?.checked;
    const treeNameVal = isUnknownName ? "ไม่ทราบชื่อ" : (f.get("name") || "ไม่ทราบชื่อ");

    const payload = {
      action: "add",
      treeName: treeNameVal,
      locationFound: f.get("zone") || "",
      approxHeight: f.get("height") || "0",
      girthSize: f.get("girth") || "0",
      dbh: dbhText,
      co2: co2Text,
      coordinator: f.get("surveyor") || "",
      images: imagesPayload,
      latitude: f.get("lat"),
      longitude: f.get("lng")
    };

    const response = await fetch(GAS_WEB_APP_URL, { method: "POST", body: JSON.stringify(payload) });
    const result = await response.json();
    if (result.status === "success") {
      alert("🎉 บันทึกข้อมูลสำเร็จ! ข้อมูลถูกส่งไปรอทีมรุกขกรตรวจสอบชื่อวิทยาศาสตร์และสุขภาพต้นไม้แล้ว");
      form.reset();
      loadTreeData();
      document.getElementById("mapSection")?.scrollIntoView({ behavior: "smooth" });
    } else {
      alert("เกิดข้อผิดพลาด: " + result.message);
    }
  } catch (error) {
    console.error(error);
    alert("❌ การเชื่อมต่อล้มเหลว กรุณาตรวจสอบอินเทอร์เน็ต");
  } finally {
    submitBtn.disabled = false;
    submitBtn.innerHTML = oldText;
  }
});

/* ===== ส่งออก CSV ===== */
if (document.getElementById("btnExport")) {
  document.getElementById("btnExport").onclick = ()=>{
    const head = "รหัส,ชื่อ,ชื่อวิทยาศาสตร์,ประเภท,บริเวณ,ความสูง(ม.),เส้นรอบวง(ซม.),DBH(ซม.),CO2(กก.),สุขภาพ,ผู้สำรวจ,สถานะ,ผู้ตรวจสอบ,ละติจูด,ลองจิจูด,หมายเหตุ";
    const rows = trees.map(t=>[t.code,t.name,t.sci,t.type,t.zone,t.height,t.girth,dbh(t.girth).toFixed(1),co2(t.girth,t.height).toFixed(1),HEALTH_TH[t.health],t.surveyor,t.status,t.verifiedBy,hasPos(t)?t.lat:"",hasPos(t)?t.lng:"",(t.note||"").replace(/,/g,"；")].join(","));
    const blob = new Blob(["\uFEFF"+head+"\n"+rows.join("\n")],{type:"text/csv;charset=utf-8"});
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "ฐานข้อมูลต้นไม้_ท่าม่วง.csv"; a.click();
  };
}

["searchBox","filterType","filterHealth"].forEach(id=>{
  const el = document.getElementById(id);
  if(el) el.addEventListener("input", ()=>{ renderTrees(); renderMap(); });
});
if (document.getElementById("btnReset")) {
  document.getElementById("btnReset").onclick = ()=>{
    document.getElementById("searchBox").value = "";
    document.getElementById("filterType").selectedIndex = 0;
    document.getElementById("filterHealth").selectedIndex = 0;
    renderTrees(); renderMap();
  };
}

// =========================================================
// 🗺️ ส่วนที่ 4: แผนที่ต้นไม้ + ปักหมุด
// =========================================================
const isTouch = window.matchMedia("(pointer: coarse)").matches;
let mainMap = null, pickMap = null, mainReady = false, pickReady = false;
let mapFitted = false, urlTreeDone = false;
let mainMarkers = [];

function mapStyle(){
  const satUrl = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
  const osmUrl = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
  return {
    version: 8,
    sources: {
      osm: { type: "raster", tileSize: 256, maxzoom: 19, attribution: "© OpenStreetMap", tiles: [osmUrl] },
      sat: { type: "raster", tileSize: 256, maxzoom: 17, attribution: "Imagery © Esri", tiles: [satUrl] }
    },
    layers: [
      { id: "osm", type: "raster", source: "osm" },
      { id: "sat", type: "raster", source: "sat", layout: { visibility: "none" } }
    ]
  };
}

class LayerToggle {
  onAdd(map){
    this._c = document.createElement("div");
    this._c.className = "maplibregl-ctrl maplibregl-ctrl-group";
    const b = document.createElement("button");
    b.type = "button"; b.title = "สลับดาวเทียม / แผนที่"; b.textContent = "🗺️";
    let sat = false;
    b.onclick = () => {
      sat = !sat;
      map.setLayoutProperty("sat", "visibility", sat ? "visible" : "none");
      map.setLayoutProperty("osm", "visibility", sat ? "none" : "visible");
      b.textContent = sat ? "🛰️" : "🗺️";
    };
    this._c.appendChild(b);
    return this._c;
  }
  onRemove(){ this._c.remove(); }
}

function treesGeo(list){
  return {
    type: "FeatureCollection",
    features: list.filter(hasPos).map(t => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [t.lng, t.lat] },
      properties: { code: t.code, health: t.health, icon: t.icon }
    }))
  };
}

function addTreeLayer(map, small){
  map.addSource("trees", { type: "geojson", data: treesGeo([]) });
  map.addLayer({
    id: "trees", type: "circle", source: "trees",
    paint: {
      "circle-color": ["match", ["get", "health"],
        "good", PIN_COLORS.good, "fair", PIN_COLORS.fair, "bad", PIN_COLORS.bad, "#6c757d"],
      "circle-radius": small ? ["interpolate", ["linear"], ["zoom"], 17, 4, 21, 9] : 8,
      "circle-stroke-width": 1.5,
      "circle-stroke-color": "#fff",
      "circle-opacity": 0.7
    }
  });
}

function renderMap(){
  const pinned = trees.filter(hasPos);
  const filteredPinned = getFilteredTrees().filter(hasPos);

  if (mainReady) {
    mainMarkers.forEach(m => m.remove());
    mainMarkers = [];

    filteredPinned.forEach(t => {
      const el = document.createElement("div");
      el.textContent = t.icon;
      el.style.cssText = `width: 34px; height: 34px; border-radius: 50%; background: #fff; border: 3px solid ${PIN_COLORS[t.health] || "#6c757d"}; display: flex; align-items: center; justify-content: center; font-size: 18px; cursor: pointer; box-shadow: 0 3px 8px rgba(0,0,0,0.35);`;

      const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 18 })
        .setHTML(`<b>${t.icon} ${esc(t.name)}</b><br><small>${t.code} · ${esc(t.zone)}</small>`);

      el.addEventListener("click", (e) => {
        e.stopPropagation();
        popup.remove();
        if (document.fullscreenElement) document.exitFullscreen();
        openModal(t.code);
      });

      if (!isTouch) {
        el.addEventListener("mouseenter", () => popup.setLngLat([t.lng, t.lat]).addTo(mainMap));
        el.addEventListener("mouseleave", () => popup.remove());
      }

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([t.lng, t.lat])
        .addTo(mainMap);
      mainMarkers.push(marker);
    });
  }

  if (pickReady && pickMap.getSource("trees")) {
    pickMap.getSource("trees").setData(treesGeo(pinned));
  }

  const info = document.getElementById("mapInfo");
  if (info && dataLoaded) info.textContent = `ปักหมุดแล้ว ${pinned.length} ต้น จากทั้งหมด ${trees.length} ต้น`;

  if (mainReady && !mapFitted && pinned.length){
    mapFitted = true;
    const b = new maplibregl.LngLatBounds();
    pinned.forEach(t => b.extend([t.lng, t.lat]));
    mainMap.fitBounds(b, { padding: 60, maxZoom: 18.5, duration: 0 });
  }

  if (mainReady && dataLoaded && !urlTreeDone){
    urlTreeDone = true;
    const code = new URLSearchParams(location.search).get("tree");
    if (code && trees.some(t => t.code === code)) { showOnMap(code); openModal(code); }
  }
}

function showOnMap(code){
  const t = trees.find(x => x.code === code);
  if (!t || !hasPos(t) || !mainReady) return;
  document.getElementById("modal").classList.remove("show");
  document.getElementById("mapSection").scrollIntoView({ behavior: "smooth" });
  mainMap.flyTo({ center: [t.lng, t.lat], zoom: 19.5, duration: 1200 });
}

function initMainMap(){
  const el = document.getElementById("treeMap");
  if (!el || !window.maplibregl) return;

  mainMap = new maplibregl.Map({
    container: el, style: mapStyle(),
    center: MAP_CENTER, zoom: MAP_START_ZOOM,
    minZoom: MAP_MIN_ZOOM, maxZoom: MAP_MAX_ZOOM,
    dragRotate: false, pitchWithRotate: false, fadeDuration: 0,
    cooperativeGestures: isTouch,
    attributionControl: { compact: true }
  });
  mainMap.touchZoomRotate.disableRotation();
  mainMap.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  mainMap.addControl(new maplibregl.FullscreenControl(), "top-right");
  mainMap.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }), "top-right");
  mainMap.addControl(new LayerToggle(), "top-right");
  mainMap.addControl(new maplibregl.ScaleControl(), "bottom-left");

  mainMap.on("load", () => { mainReady = true; renderMap(); });
  new ResizeObserver(() => mainMap.resize()).observe(el);
}

function setPickStatus(text, cls = ""){
  const s = document.getElementById("pickStatus");
  if (!s) return;
  s.textContent = text;
  s.className = "pick-status " + cls;
}
function setPicked(c, extra = ""){
  form.elements.lat.value = c.lat.toFixed(7);
  form.elements.lng.value = c.lng.toFixed(7);
  setPickStatus(`✅ ปักหมุดแล้ว: ${c.lat.toFixed(6)}, ${c.lng.toFixed(6)} ${extra}`, "ok");
}
function clearPicked(){
  if (!form || !form.elements.lat) return;
  form.elements.lat.value = "";
  form.elements.lng.value = "";
  setPickStatus("ยังไม่ได้ปักหมุด: เลื่อนแผนที่ หรือกด “ใช้ตำแหน่งของฉัน”");
}

function initPicker(){
  const el = document.getElementById("pickMap");
  if (!el || !window.maplibregl) return;

  pickMap = new maplibregl.Map({
    container: el, style: mapStyle(),
    center: MAP_CENTER, zoom: 18.5,
    minZoom: MAP_MIN_ZOOM, maxZoom: MAP_MAX_ZOOM,
    dragRotate: false, pitchWithRotate: false, fadeDuration: 0,
    attributionControl: { compact: true }
  });
  pickMap.touchZoomRotate.disableRotation();
  pickMap.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  pickMap.addControl(new LayerToggle(), "top-right");
  pickMap.on("load", () => { addTreeLayer(pickMap, true); pickReady = true; renderMap(); });

  const pin = document.getElementById("pickPin");
  let userMoving = false, gpsNote = "";
  pickMap.on("movestart", e => {
    pin.classList.add("lift");
    if (e.originalEvent || e.fromUser) userMoving = true;
  });
  pickMap.on("moveend", () => {
    pin.classList.remove("lift");
    if (userMoving) { setPicked(pickMap.getCenter(), gpsNote); gpsNote = ""; }
    userMoving = false;
  });
  pickMap.on("click", e => pickMap.easeTo({ center: e.lngLat }, { fromUser: true }));

  document.getElementById("btnPickGps").onclick = () => {
    if (!navigator.geolocation) return setPickStatus("❌ อุปกรณ์นี้ไม่รองรับ GPS", "warn");
    setPickStatus("📡 กำลังหาตำแหน่ง...");
    navigator.geolocation.getCurrentPosition(p => {
      const c = { lng: p.coords.longitude, lat: p.coords.latitude };
      gpsNote = `(GPS ±${Math.round(p.coords.accuracy)} ม.)`;
      setPicked(c, gpsNote);
      pickMap.flyTo({ center: [c.lng, c.lat], zoom: 19.5 }, { fromUser: true });
    }, err => setPickStatus("❌ หาตำแหน่งไม่ได้: " + err.message, "warn"),
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  };
  document.getElementById("btnPickClear").onclick = clearPicked;
  new ResizeObserver(() => pickMap.resize()).observe(el);
}

(function initBurger(){
  const burger = document.getElementById("burger");
  const menu = document.getElementById("menu");
  if (!burger || !menu) return;
  const setOpen = open => {
    menu.classList.toggle("open", open);
    burger.textContent = open ? "✕" : "☰";
  };
  burger.addEventListener("click", e => { e.stopPropagation(); setOpen(!menu.classList.contains("open")); });
  menu.querySelectorAll("a").forEach(a => a.addEventListener("click", () => setOpen(false)));
  document.addEventListener("click", e => { if (!menu.contains(e.target)) setOpen(false); });
})();

initMainMap();
initPicker();
window.addEventListener("DOMContentLoaded", loadTreeData);
