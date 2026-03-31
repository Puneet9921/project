// ==========================================
// 1. GLOBAL VARIABLES
// ==========================================
let flightData = []; // Stores data for CSV download
let gpsChart = null, txChart = null;
let map = null, marker = null;
let scene, camera, renderer, rocketModel, rocketGroup;

// Metrics
let gpsPacketCount = 0, txPacketCount = 0;
const MAX_POINTS = 50;

// Rotation Data
let targetRot = { x: 0, y: 0, z: 0 };
let currentRot = { x: 0, y: 0, z: 0 };


// ==========================================
// 2. CRITICAL: POPUP FUNCTION
// ==========================================
window.openPopup = function() {
  if (window.api) {
    window.api.openPopup();
  } else {
    alert("Error: Electron API not found.");
  }
};


// ==========================================
// 3. INITIALIZATION & LOGIC
// ==========================================
document.addEventListener("DOMContentLoaded", () => {
  // Init Visuals
  initMap();
  initCharts();
  init3D();
  startClock();

  // --- CONNECT BUTTON LOGIC ---
  const connectBtn = document.getElementById("connectBtn");
  if (connectBtn) {
    connectBtn.addEventListener("click", async () => {
      if (!window.api) return alert("API Error: Run via 'npm start'");

      const ports = await window.api.listPorts();
      if (ports.length === 0) return alert("No USB Ports Found");

      // Populate Modal
      const select = document.getElementById("portSelect");
      select.innerHTML = ""; 
      ports.forEach(port => {
        const option = document.createElement("option");
        option.value = port.path;
        option.text = port.friendlyName || port.path; 
        select.appendChild(option);
      });

      // Show Modal
      document.getElementById("portModal").style.display = "flex";
    });
  }

  // --- DOWNLOAD BUTTON LOGIC (Fixed) ---
  const downloadBtn = document.getElementById("downloadBtn");
  if (downloadBtn) {
    downloadBtn.addEventListener("click", downloadData);
  }

  // --- REFRESH LOGIC (Fixed) ---
  // We use a global function for refresh to ensure clean disconnect
  // ==========================================
// REFRESH LOGIC (Clean Disconnect)
// ==========================================
window.handleRefresh = async function() {
    if (window.api) {
        console.log("Closing USB Port...");
        // 1. Force the backend to close the port
        await window.api.disconnectPort(); 
    }
    
    // 2. NOW reload the page
    // This resets all charts, numbers, and variables to 0 automatically
    window.location.reload();
  };
  // Listen for Data
  if (window.api) {
    window.api.onSerialData((line) => processData(line));
  }
});


// ==========================================
// 4. CORE FUNCTIONS (Download & Modal)
// ==========================================

// --- DOWNLOAD FUNCTION ---
function downloadData() {
    if (flightData.length === 0) {
        return alert("No data recorded yet. Connect and receive data first.");
    }

    // 1. Create CSV Content
    const csvContent = "data:text/csv;charset=utf-8," 
        + "Raw Telemetry Data\n" 
        + flightData.join("\n");

    // 2. Encode URI
    const encodedUri = encodeURI(csvContent);

    // 3. Create Hidden Link and Click it
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Telemetry_${new Date().getTime()}.csv`);
    document.body.appendChild(link);
    
    link.click();
    document.body.removeChild(link);
}

// --- MODAL FUNCTIONS ---
window.closeModal = function() {
  document.getElementById("portModal").style.display = "none";
};

window.confirmConnect = async function() {
  const select = document.getElementById("portSelect");
  const selectedPath = select.value;

  if (!selectedPath) return alert("Please select a port.");

  try {
    await window.api.connectPort(selectedPath);
    
    // UI Update
    const btn = document.getElementById("connectBtn");
    btn.innerHTML = "CONNECTED";
    btn.style.color = "#6be2be";
    btn.style.borderColor = "#6be2be";
    btn.disabled = true;

    closeModal();
  } catch (err) {
    alert("Failed to connect: " + err);
  }
};


// ==========================================
// 5. DATA PROCESSING
// ==========================================
function processData(line) {
  // 1. Save Data for Download
  flightData.push(line);

  // TX PACKET
  const tx = line.match(/<TX:([^>]+)>/);
  if (tx) {
    const d = tx[1];
    setText("tx-count", `TX: ${++txPacketCount}`);
    
    setText("tx-alt", getVal(d, "AltKF"));
    setText("tx-temp", getVal(d, "Temp"));
    setText("tx-velocity", getVal(d, "Vel"));
    setText("tx-x", getVal(d, "X\\+"), "X+=");
    setText("tx-x-neg", getVal(d, "X\\-"), "X-=");
    setText("tx-y", getVal(d, "Y\\+"), "Y+=");
    setText("tx-y-neg", getVal(d, "Y\\-"), "Y-=");

    if (txChart) pushData(txChart, getVal(d, "AltKF"));

    // 3D Rotation
    targetRot.x = (parseFloat(getVal(d, "Y\\+")) - parseFloat(getVal(d, "Y\\-"))) * (Math.PI / 180);
    targetRot.z = -(parseFloat(getVal(d, "X\\+")) - parseFloat(getVal(d, "X\\-"))) * (Math.PI / 180);
    targetRot.y = parseFloat(getVal(d, "Yaw|Z")) * (Math.PI / 180);
  }

  // GPS PACKET
  const gps = line.match(/<GPS:([^>]+)>/);
  if (gps) {
    const d = gps[1];
    const lat = parseFloat(getVal(d, "Lat"));
    const lon = parseFloat(getVal(d, "Lon"));
    
    setText("gps-count", `GPS: ${++gpsPacketCount}`);
    setText("lat", lat);
    setText("lon", lon);
    setText("gps-speed", getVal(d, "Speed"));
    setText("gps-alt", getVal(d, "Alt"));

    if (gpsChart) pushData(gpsChart, getVal(d, "Alt"));

    if (map && marker && lat !== 0 && lon !== 0) {
      marker.setLatLng([lat, lon]);
      map.panTo([lat, lon]);
    }
  }
}

// ==========================================
// 6. HELPER FUNCTIONS
// ==========================================
function setText(id, val, prefix = "") {
  const el = document.getElementById(id);
  if (el) el.innerText = prefix + val;
}

function getVal(str, key) {
  const m = str.match(new RegExp(`${key}[=:]*([-0-9.]+)`, "i"));
  return m ? m[1] : "0";
}

function startClock() {
  setInterval(() => {
    setText("timer-realtime", new Date().toLocaleTimeString('en-GB', { hour12: false }));
  }, 1000);
}

function pushData(chart, val) {
  if (!chart) return;
  const num = parseFloat(val) || 0;
  chart.data.labels.push("");
  chart.data.datasets[0].data.push(num);
  if (chart.data.labels.length > MAX_POINTS) {
    chart.data.labels.shift();
    chart.data.datasets[0].data.shift();
  }
  chart.update("none");
}

// ==========================================
// 7. VISUALIZERS
// ==========================================
function initCharts() {
  gpsChart = createChart("gpsAltChart", "#00d2ff");
  txChart = createChart("txAltChart", "#00ff00");
}

function createChart(id, color) {
  const ctx = document.getElementById(id);
  if (!ctx) return null;
  return new Chart(ctx, {
    type: "line",
    data: { labels: [], datasets: [{ data: [], borderColor: color, borderWidth: 2, pointRadius: 0, tension: 0.3 }] },
    options: { 
      responsive: true, maintainAspectRatio: false, animation: false,
      plugins: { legend: { display: false } }, 
      scales: { x: { display: false }, y: { grid: { color: "rgba(255,255,255,0.1)" }, ticks: { color: "#888" } } } 
    }
  });
}

function initMap() {
  const el = document.getElementById("map");
  if (!el) return;
  try {
    map = L.map(el, { zoomControl: false }).setView([12.935, 77.534], 15);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png").addTo(map);
    marker = L.marker([12.935, 77.534]).addTo(map);
  } catch(e) { console.warn("Map offline"); }
}

function init3D() {
  const container = document.getElementById("rocket3d");
  if (!container) return;

  scene = new THREE.Scene();
  const aspect = container.clientWidth / container.clientHeight;
  camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 1000);
  camera.position.set(0, 5, 22);

  renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setSize(container.clientWidth, container.clientHeight);
  container.appendChild(renderer.domElement);

  const ambient = new THREE.AmbientLight(0x404040, 2); scene.add(ambient);
  const dirLight = new THREE.DirectionalLight(0xffffff, 2); dirLight.position.set(5, 10, 7); scene.add(dirLight);

  rocketGroup = new THREE.Group(); scene.add(rocketGroup);

  new THREE.GLTFLoader().load("rocket.glb", gltf => {
    rocketModel = gltf.scene;
    const box = new THREE.Box3().setFromObject(rocketModel);
    const size = box.getSize(new THREE.Vector3());
    const scale = 14 / Math.max(size.x, size.y, size.z);
    rocketModel.scale.setScalar(scale);
    rocketModel.rotation.x = -Math.PI / 2;
    rocketGroup.add(rocketModel);
  });

  function animate() {
    requestAnimationFrame(animate);
    currentRot.x += (targetRot.x - currentRot.x) * 0.1;
    currentRot.y += (targetRot.y - currentRot.y) * 0.1;
    currentRot.z += (targetRot.z - currentRot.z) * 0.1;
    if (rocketGroup) rocketGroup.rotation.set(currentRot.x, currentRot.y, currentRot.z);
    renderer.render(scene, camera);
  }
  animate();
}