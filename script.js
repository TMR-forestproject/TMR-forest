function driveImg(s, size = 800) {
  const m = String(s || "").match(/drive\.google\.com\/[^\s]*?([-\w]{25,})/);
  return m ? `https://drive.google.com/thumbnail?id=${m[1]}&sz=w${size}` : "";
}

// =========================================================
// ⚙️ ตั้งค่า
// =========================================================
const SHEETDB_URL = "https://sheetdb.io/api/v1/m7x855pegxfiw";
const GAS_WEB_APP_URL = "https://script.google.com/macros/s/AKfycbz5irdzKMOYK4SjyGn6E-M__t-xAKypStF-FbsTo5R7QpFDaDOr7D3qF6ybTXMjzn-2/exec";

const MAP_CENTER = [99.64147, 13.960325]; // [ลองจิจูด, ละติจูด] กลางโรงเรียน *** ตรวจให้ตรงพิกัดจริง ***
const MAP_START_ZOOM = 16;
const MAP_MIN_ZOOM = 1;
const MAP_MAX_ZOOM = 17.5;
const LAT_COL = "ละติจูด";   // ชื่อหัวคอลัมน์ใน Google Sheet (ต้องตรงทุกตัวอักษร)
const LNG_COL = "ลองจิจูด";
const PIN_COLORS = { good: "#2e8b57", fair: "#e0a020", bad: "#d9534f" };

let trees = [];
let dataLoaded = false;

/* ===== สูตรคำนวณของระบบ ===== */
const dbh  = g => g / Math.PI;
const bio  = (g,h) => 0.0509 * 0.6 * Math.pow(dbh(g),2) * h;
const co2  = (g,h) => bio(g,h) * 0.47 * 3.67;
const HEALTH_TH = {good:"สมบูรณ์ดี", fair:"ต้องเฝ้าระวัง", bad:"ต้องดูแลด่วน"};
const HEALTH_EN = {"สมบูรณ์ดี":"good", "ต้องเฝ้าระวัง":"fair", "ต้องดูแลด่วน":"bad"};
const ICONS = {"ไม้ยืนต้น":"🌳","ไม้ดอก":"🌸","ไม้ผล":"🍎","ไม้พุ่ม":"🌿"};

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

/* ===== 🔄 โหลดข้อมูลจาก Google Sheets ===== */
function loadTreeData() {
  fetch(SHEETDB_URL, { cache: "no-store" })
    .then(response => {
      if (!response.ok) throw new Error("ดึงข้อมูลจาก API ไม่สำเร็จ");
      return response.json();
    })
    .then(data => {
      if (Array.isArray(data)) {
        trees = data.map((item, index) => {
          let healthKey = "good";
          const hValue = item["สุขภาพต้นไม้ *"] || "";
          if (hValue.includes("เฝ้าระวัง")) healthKey = "fair";
          if (hValue.includes("ด่วน") || hValue.includes("ผุ")) healthKey = "bad";

          const treeType = item["ประเภท *"] || "ไม้ยืนต้น";
          const treeName = item["ชื่อต้นไม้(ไทย) *"] || "ไม่ระบุชื่อ";
          const lat = toNum(item[LAT_COL]);
          const lng = toNum(item[LNG_COL]);
          const validPos = Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

          return {
            code: `TMR-${String(index + 1).padStart(3, "0")}`,
            name: treeName,
            sci: item["ชื่อวิทยาศาสตร์"] || "-",
            type: treeType,
            zone: item["บริเวณที่พบ *"] || "ไม่ระบุบริเวณ",
            height: parseFloat(item["ความสูงโดยประมาณ (เมตร) *"] || 0),
            girth: parseFloat(item["เส้นรอบวงลำต้นที่ 1.30 ม. (ซม.) *"]) || 0,
            health: healthKey,
            surveyor: item["ผู้สำรวจ *"] || "ไม่ระบุนาม",
            note: item["บันทึกเพิ่มเติม"] || "-",
            photo: item["ลิงก์รูปภาพ"] || "",
            icon: ICONS[treeType] || "🌳",
            lat: validPos ? lat : NaN,
            lng: validPos ? lng : NaN
          };
        });
        dataLoaded = true;
        console.log("🔄 ซิงค์ข้อมูลสำเร็จ จำนวน:", trees.length);
        refresh();
      }
    })
    .catch(error => {
      console.error("เกิดข้อผิดพลาดในการโหลดข้อมูล:", error);
      const info = document.getElementById("mapInfo");
      if (info) info.textContent = "⚠️ โหลดข้อมูลไม่สำเร็จ ลองรีเฟรชหน้าเว็บ";
    });
}

/* ===== สถิติ Hero ===== */
function renderStats(){
  const total = trees.length;
  const species = new Set(trees.map(t=>t.name)).size;
  const carbon = trees.reduce((s,t)=>s+co2(t.girth,t.height),0);
  const good = trees.filter(t=>t.health==="good").length;

  animate(document.getElementById("stTotal"), total);
  animate(document.getElementById("stSpecies"), species);
  animate(document.getElementById("stCarbon"), Math.round(carbon));

  const healthEl = document.getElementById("stHealth");
  if(healthEl) healthEl.textContent = (total ? Math.round(good/total*100) : 0) + "%";
}

function animate(el,target){
  if (!el) return;
  clearInterval(el._timer);
  let n=0, step=Math.max(1,Math.ceil(target/30));
  if (target === 0) { el.textContent = "0"; return; }
  el._timer=setInterval(()=>{ n+=step; if(n>=target){n=target;clearInterval(el._timer);} el.textContent=n.toLocaleString();},30);
}

/* ===== ตัวกรอง (ใช้ร่วมกันทั้งการ์ดและแผนที่) ===== */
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
        ${driveImg(t.photo,400)
          ? `<img src="${driveImg(t.photo,400)}" alt="" loading="lazy" onerror="this.remove()">`
          : t.icon}
      </div>
      <div class="tc-body">
        <h4>${esc(t.name)}</h4>
        <p class="sci">${esc(t.sci)}</p>
        <div class="meta"><span>📍 ${esc(t.zone)}</span><span>↕ ${t.height} ม.</span></div>
        <div class="meta"><span>🌲 ${esc(t.type)}</span><span>⌀ ${dbh(t.girth).toFixed(1)} ซม.</span></div>
        <span class="badge ${t.health}">${HEALTH_TH[t.health]}</span>
      </div>
    </article>`).join("") : `<p style="grid-column:1/-1;text-align:center;color:#889;padding:40px 0">😢 ไม่พบข้อมูล</p>`;

  grid.querySelectorAll(".tree-card").forEach(c=> c.onclick = ()=> openModal(c.dataset.code));
}

/* ===== Modal หน้าข้อมูลต้นไม้ ===== */
function openModal(code){
  const t = trees.find(x=>x.code===code); if(!t) return;
  document.getElementById("modalBody").innerHTML = `
    ${driveImg(t.photo)
      ? `<img class="modal-photo" src="${driveImg(t.photo)}" alt="" onerror="this.remove()">`
      : `<div style="font-size:3rem;text-align:center">${t.icon}</div>`}
    <h3 style="text-align:center">${esc(t.name)}</h3>
    <p style="text-align:center;font-style:italic;color:#889;margin-bottom:18px">${esc(t.sci)}</p>
    <div class="info-line"><span>รหัสต้นไม้</span><b>${t.code}</b></div>
    <div class="info-line"><span>ประเภท</span><b>${esc(t.type)}</b></div>
    <div class="info-line"><span>บริเวณ</span><b>${esc(t.zone)}</b></div>
    <div class="info-line"><span>ความสูง</span><b>${t.height} เมตร</b></div>
    <div class="info-line"><span>เส้นรอบวง</span><b>${t.girth} ซม.</b></div>
    <div class="info-line"><span>DBH</span><b>${dbh(t.girth).toFixed(1)} ซม.</b></div>
    <div class="info-line"><span>CO₂ ที่กักเก็บ</span><b>${co2(t.girth,t.height).toFixed(1)} กก.</b></div>
    <div class="info-line"><span>สุขภาพ</span><b class="badge ${t.health}" style="margin:0">${HEALTH_TH[t.health]}</b></div>
    <div class="info-line"><span>ผู้สำรวจ</span><b>${esc(t.surveyor)}</b></div>
    <div class="info-line"><span>พิกัด</span><b>${hasPos(t) ? `${t.lat.toFixed(6)}, ${t.lng.toFixed(6)}` : "ยังไม่ได้ปักหมุด"}</b></div>
    <p style="margin-top:14px;font-size:.88rem;color:#556">📝 ${esc(t.note)}</p>
    ${hasPos(t) ? `
    <div class="map-actions">
      <button type="button" class="map-btn" onclick="showOnMap('${t.code}')">📍 ดูบนแผนที่</button>
      <a class="map-btn" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${t.lat},${t.lng}">🧭 นำทาง</a>
    </div>` : ""}`;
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

  document.getElementById("chartHealth").innerHTML = ["good","fair","bad"].map(h=>{
    const n = trees.filter(t=>t.health===h).length; const pct = trees.length ? (n/trees.length*100) : 0;
    return `<div class="bar-row"><div style="display:flex;justify-content:space-between"><span>${HEALTH_TH[h]}</span><b>${n} ต้น (${pct.toFixed(0)}%)</b></div>
    <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${PIN_COLORS[h]}"></div></div></div>`; }).join("");
}

// =========================================================
// 🧮 ส่วนที่ 2: คำนวณเรียลไทม์ และพรีวิวรูปภาพ
// =========================================================
const form = document.getElementById("treeForm");
const fileInput = document.getElementById("fileInput");
const uploadBox = document.getElementById("uploadBox");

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
  // กด "ล้างฟอร์ม" หรือบันทึกสำเร็จ → ล้างรูป ค่าคำนวณ และหมุด
  form.addEventListener("reset", ()=> setTimeout(()=>{
    clearSelectedImage(); resetCalc(); clearPicked();
  }, 0));
}

uploadBox?.addEventListener("click", (e) => {
  e.preventDefault();
  if (fileInput) fileInput.click();
});

fileInput?.addEventListener("change", () => {
  const previewContainer = document.getElementById("previewContainer");
  if (!previewContainer) return;
  previewContainer.innerHTML = "";

  if (fileInput.files && fileInput.files.length > 0) {
    const file = fileInput.files[0];
    const fileSizeMB = (file.size / (1024 * 1024)).toFixed(2);
    const reader = new FileReader();
    reader.onload = function(e) {
      previewContainer.innerHTML = `
        <div style="width: 100%;">
          <div class="preview-item">
            <img src="${e.target.result}" alt="Preview ต้นไม้">
            <button type="button" onclick="clearSelectedImage()">✕</button>
          </div>
          <div style="margin-top: 8px; font-size: 0.82rem; color: #556; line-height: 1.4;">
            <span style="color: var(--green2); font-weight: 600;">📸 เลือกสำเร็จ:</span> ${esc(file.name)}
            <br><span style="color: #778;">ขนาดไฟล์ต้นฉบับ: ${fileSizeMB} MB</span>
            <span style="color: #007bff; font-weight: 600;">(ระบบจะบีบอัดไฟล์ภาพให้อัตโนมัติ)</span>
          </div>
        </div>`;
    };
    reader.readAsDataURL(file);
  }
});

function clearSelectedImage() {
  if(fileInput) fileInput.value = "";
  const previewContainer = document.getElementById("previewContainer");
  if(previewContainer) previewContainer.innerHTML = "";
}

// =========================================================
// 💾 ส่วนที่ 3: บันทึกข้อมูล (พร้อมพิกัด)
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
  if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
    alert("❌ กรุณาเลือกรูปภาพต้นไม้ก่อนกดบันทึกข้อมูล");
    return;
  }

  submitBtn.disabled = true;
  submitBtn.innerHTML = "⏳ กำลังบันทึก...";

  let selectedHealth = "สมบูรณ์ดี";
  if (f.get("health") === "fair") selectedHealth = "ต้องเฝ้าระวัง";
  if (f.get("health") === "bad") selectedHealth = "ต้องดูแลด่วน";

  const dbhText = document.getElementById("cDbh").textContent.replace(" ซม.", "").trim();
  const co2Text = document.getElementById("cCo2").textContent.replace(" กก.", "").trim();

  const reader = new FileReader();
  reader.readAsDataURL(fileInput.files[0]);
  reader.onload = function (event) {
    const img = new Image();
    img.src = event.target.result;
    img.onload = async function () {
      const canvas = document.createElement("canvas");
      const MAX_WIDTH = 1000;
      let width = img.width, height = img.height;
      if (width > MAX_WIDTH) { height *= MAX_WIDTH / width; width = MAX_WIDTH; }
      canvas.width = width; canvas.height = height;
      canvas.getContext("2d").drawImage(img, 0, 0, width, height);
      const pureBase64Text = canvas.toDataURL("image/jpeg", 0.75).split(",")[1];

      const payload = {
        treeName: f.get("name") || "",
        scienceName: f.get("sci") || "-",
        treeType: f.get("type") || "",
        locationFound: f.get("zone") || "",
        approxHeight: f.get("height") || "0",
        girthSize: f.get("girth") || "0",
        dbh: dbhText,
        co2: co2Text,
        treeHealth: selectedHealth,
        coordinator: f.get("surveyor") || "",
        note: f.get("note") || "-",
        imageBase64: pureBase64Text,
        imageType: "image/jpeg",
        latitude: f.get("lat"),
        longitude: f.get("lng")
      };

      try {
        const response = await fetch(GAS_WEB_APP_URL, { method: "POST", body: JSON.stringify(payload) });
        const result = await response.json();
        if (result.status === "success") {
          alert("🎉 บันทึกข้อมูล รูปภาพ และตำแหน่งต้นไม้สำเร็จ!");
          form.reset();
          loadTreeData();
          document.getElementById("mapSection")?.scrollIntoView({ behavior: "smooth" });
        } else {
          alert("เกิดข้อผิดพลาดจากเซิร์ฟเวอร์: " + result.message);
        }
      } catch (error) {
        console.error(error);
        alert("❌ การเชื่อมต่อล้มเหลว กรุณาตรวจสอบอินเทอร์เน็ตหรือลิงก์ Web App");
      } finally {
        submitBtn.disabled = false;
        submitBtn.innerHTML = oldText;
      }
    };
  };
});

/* ===== ส่งออก CSV ===== */
if (document.getElementById("btnExport")) {
  document.getElementById("btnExport").onclick = ()=>{
    const head = "รหัส,ชื่อ,ชื่อวิทยาศาสตร์,ประเภท,บริเวณ,ความสูง(ม.),เส้นรอบวง(ซม.),DBH(ซม.),CO2(กก.),สุขภาพ,ผู้สำรวจ,ละติจูด,ลองจิจูด,หมายเหตุ";
    const rows = trees.map(t=>[t.code,t.name,t.sci,t.type,t.zone,t.height,t.girth,dbh(t.girth).toFixed(1),co2(t.girth,t.height).toFixed(1),HEALTH_TH[t.health],t.surveyor,hasPos(t)?t.lat:"",hasPos(t)?t.lng:"",(t.note||"").replace(/,/g,"；")].join(","));
    const blob = new Blob(["\uFEFF"+head+"\n"+rows.join("\n")],{type:"text/csv;charset=utf-8"});
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "ฐานข้อมูลต้นไม้_ท่าม่วง.csv"; a.click();
  };
}

/* ===== ตัวกรอง → อัปเดตการ์ดและแผนที่ ===== */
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
// 🗺️ ส่วนที่ 4: แผนที่ต้นไม้ (ดูอย่างเดียว) + ปักหมุดในแบบบันทึก
// =========================================================
const isTouch = window.matchMedia("(pointer: coarse)").matches;
let mainMap = null, pickMap = null, mainReady = false, pickReady = false;
let mapFitted = false, urlTreeDone = false;

function mapStyle(){
  return {
    version: 8,
    sources: {
      sat: { type: "raster", tileSize: 256, maxzoom: 17, attribution: "Imagery © Esri",
        tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"] },
      osm: { type: "raster", tileSize: 256, maxzoom: 19, attribution: "© OpenStreetMap",
        tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"] }
    },
    layers: [
      { id: "osm", type: "raster", source: "osm", layout: { visibility: "none" } },
      { id: "sat", type: "raster", source: "sat" }
    ]
  };
}

// ปุ่มสลับ ดาวเทียม / แผนที่ถนน
class LayerToggle {
  onAdd(map){
    this._c = document.createElement("div");
    this._c.className = "maplibregl-ctrl maplibregl-ctrl-group";
    const b = document.createElement("button");
    b.type = "button"; b.title = "สลับดาวเทียม / แผนที่"; b.textContent = "🗺️";
    let sat = true;
    b.onclick = () => {
      sat = !sat;
      map.setLayoutProperty("sat", "visibility", sat ? "visible" : "none");
      map.setLayoutProperty("osm", "visibility", sat ? "none" : "visible");
      b.textContent = sat ? "🗺️" : "🛰️";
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
      properties: { code: t.code, health: t.health }
    }))
  };
}

function addTreeLayer(map, small){
  map.addSource("trees", { type: "geojson", data: treesGeo([]) });
  if (!small) map.addLayer({
    id: "tree-selected", type: "circle", source: "trees",
    filter: ["==", ["get", "code"], ""],
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 17, 15, 21, 30],
      "circle-color": "rgba(255,255,255,.35)",
      "circle-stroke-color": "#fff", "circle-stroke-width": 3
    }
  });
  map.addLayer({
    id: "trees", type: "circle", source: "trees",
    paint: {
      "circle-color": ["match", ["get", "health"],
        "good", PIN_COLORS.good, "fair", PIN_COLORS.fair, "bad", PIN_COLORS.bad, "#777"],
      "circle-radius": small ? ["interpolate", ["linear"], ["zoom"], 17, 4, 21, 9]
                             : ["interpolate", ["linear"], ["zoom"], 17, 8, 21, 16],
      "circle-stroke-width": small ? 1.5 : 2.5,
      "circle-stroke-color": "#fff",
      "circle-opacity": small ? 0.7 : 1
    }
  });
}

function renderMap(){
  const pinned = trees.filter(hasPos);
  if (mainReady) mainMap.getSource("trees").setData(treesGeo(getFilteredTrees()));
  if (pickReady) pickMap.getSource("trees").setData(treesGeo(pinned));

  const info = document.getElementById("mapInfo");
  if (info && dataLoaded) info.textContent = `ปักหมุดแล้ว ${pinned.length} ต้น จากทั้งหมด ${trees.length} ต้น`;

  // ครั้งแรก: ซูมให้เห็นหมุดทั้งหมด
  if (mainReady && !mapFitted && pinned.length){
    mapFitted = true;
    const b = new maplibregl.LngLatBounds();
    pinned.forEach(t => b.extend([t.lng, t.lat]));
    mainMap.fitBounds(b, { padding: 60, maxZoom: 18.5, duration: 0 });
  }
  // เปิดต้นไม้จากลิงก์ เช่น ?tree=TMR-001 (ใช้ทำ QR Code)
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
  mainMap.setFilter("tree-selected", ["==", ["get", "code"], code]);
  mainMap.flyTo({ center: [t.lng, t.lat], zoom: 19.5, duration: 1200 });
}

/* ---------- แผนที่หลัก: ดูอย่างเดียว กดหมุด = เปิดข้อมูล ---------- */
function initMainMap(){
  const el = document.getElementById("treeMap");
  if (!el || !window.maplibregl) return;

  mainMap = new maplibregl.Map({
    container: el, style: mapStyle(),
    center: MAP_CENTER, zoom: MAP_START_ZOOM,
    minZoom: MAP_MIN_ZOOM, maxZoom: MAP_MAX_ZOOM,
    dragRotate: false, pitchWithRotate: false, fadeDuration: 0,
    cooperativeGestures: isTouch,              // มือถือ: สองนิ้วเลื่อนแผนที่ นิ้วเดียวเลื่อนหน้าเว็บ
    attributionControl: { compact: true },
    locale: {
      "CooperativeGesturesHandler.WindowsHelpText": "กด Ctrl ค้างไว้แล้วเลื่อนลูกกลิ้งเพื่อซูม",
      "CooperativeGesturesHandler.MacHelpText": "กด ⌘ ค้างไว้แล้วเลื่อนเพื่อซูม",
      "CooperativeGesturesHandler.MobileHelpText": "ใช้สองนิ้วเลื่อนแผนที่ หรือกดปุ่ม ⛶ เพื่อเต็มจอ"
    }
  });
  mainMap.touchZoomRotate.disableRotation();
  mainMap.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  mainMap.addControl(new maplibregl.FullscreenControl(), "top-right");
  mainMap.addControl(new maplibregl.GeolocateControl({
    positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }), "top-right");
  mainMap.addControl(new LayerToggle(), "top-right");
  mainMap.addControl(new maplibregl.ScaleControl(), "bottom-left");

  const hover = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 14 });

  mainMap.on("load", () => {
    addTreeLayer(mainMap, false);
    mainReady = true;

    // กดหมุด (ขยายพื้นที่กดบนมือถือให้กดง่าย)
    mainMap.on("click", e => {
      const r = isTouch ? 18 : 6, p = e.point;
      const f = mainMap.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], { layers: ["trees"] })[0];
      if (!f) return;
      hover.remove();
      const code = f.properties.code;
      mainMap.setFilter("tree-selected", ["==", ["get", "code"], code]);
      if (document.fullscreenElement) document.exitFullscreen();
      openModal(code);
    });

    if (!isTouch){
      mainMap.on("mouseenter", "trees", e => {
        mainMap.getCanvas().style.cursor = "pointer";
        const t = trees.find(x => x.code === e.features[0].properties.code);
        if (t) hover.setLngLat(e.features[0].geometry.coordinates)
          .setHTML(`<b>${t.icon} ${esc(t.name)}</b><br><small>${t.code} · ${esc(t.zone)}</small>`)
          .addTo(mainMap);
      });
      mainMap.on("mouseleave", "trees", () => { mainMap.getCanvas().style.cursor = ""; hover.remove(); });
    }
    renderMap();
  });
  new ResizeObserver(() => mainMap.resize()).observe(el);
}

/* ---------- ปักหมุดในแบบบันทึก (แบบ Grab) ---------- */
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
  // แตะบนแผนที่ = ย้ายหมุดไปจุดนั้น
  pickMap.on("click", e => pickMap.easeTo({ center: e.lngLat }, { fromUser: true }));

  document.getElementById("btnPickGps").onclick = () => {
    if (!navigator.geolocation) return setPickStatus("❌ อุปกรณ์นี้ไม่รองรับ GPS", "warn");
    setPickStatus("📡 กำลังหาตำแหน่ง... (ครั้งแรกให้กด “อนุญาต”)");
    navigator.geolocation.getCurrentPosition(p => {
      const c = { lng: p.coords.longitude, lat: p.coords.latitude };
      gpsNote = `(GPS ±${Math.round(p.coords.accuracy)} ม. เลื่อนปรับให้ตรงพุ่มไม้ได้)`;
      setPicked(c, gpsNote);
      pickMap.flyTo({ center: [c.lng, c.lat], zoom: 19.5 }, { fromUser: true });
    }, err => setPickStatus("❌ หาตำแหน่งไม่ได้: " + err.message, "warn"),
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  };
  document.getElementById("btnPickClear").onclick = clearPicked;

  new ResizeObserver(() => pickMap.resize()).observe(el);
}

// =========================================================
// 📱 ส่วนที่ 5: เมนูมือถือ (☰)
// =========================================================
(function initBurger(){
  const burger = document.getElementById("burger");
  const menu = document.getElementById("menu");
  if (!burger || !menu) return;
  const setOpen = open => {
    menu.classList.toggle("open", open);
    burger.textContent = open ? "✕" : "☰";
    burger.setAttribute("aria-expanded", open);
  };
  burger.addEventListener("click", e => { e.stopPropagation(); setOpen(!menu.classList.contains("open")); });
  menu.querySelectorAll("a").forEach(a => a.addEventListener("click", () => setOpen(false)));
  document.addEventListener("click", e => { if (!menu.contains(e.target)) setOpen(false); });
  window.addEventListener("resize", () => { if (window.innerWidth > 860) setOpen(false); });
})();

// =========================================================
// 🚀 เริ่มทำงาน
// =========================================================
initMainMap();
initPicker();
window.addEventListener("DOMContentLoaded", loadTreeData);
