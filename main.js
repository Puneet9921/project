const { app, BrowserWindow, ipcMain } = require("electron");
const { SerialPort } = require("serialport");
const { ReadlineParser } = require("@serialport/parser-readline");
const path = require("path");

let mainWindow = null;
let popupWindow = null;
let port = null;

/* ======================================================
   1. WINDOW CREATION
====================================================== */

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    title: "Agnihotri Aerospace HUD",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"), // Secure Bridge
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false, // Required for some serialport versions
    },
  });

  mainWindow.loadFile("index.html");

  mainWindow.on("closed", () => {
    mainWindow = null;
    // Optional: Close popup if main window closes
    if (popupWindow) popupWindow.close();
  });
}

// Ensure app is ready before creating windows
app.whenReady().then(createMainWindow);

/* ======================================================
   2. IPC HANDLERS (The Bridge Logic)
====================================================== */

// --- OPEN POPUP WINDOW ---
ipcMain.handle("open-popup", () => {
  if (popupWindow) {
    popupWindow.focus();
    return;
  }

  popupWindow = new BrowserWindow({
    width: 1100,
    height: 700,
    title: "Telemetry Analysis",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"), // Use SAME preload
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  popupWindow.loadFile("popup.html");

  popupWindow.on("closed", () => {
    popupWindow = null;
  });
});

// --- LIST SERIAL PORTS ---
ipcMain.handle("list-ports", async () => {
  try {
    const ports = await SerialPort.list();
    console.log("Ports found:", ports);
    return ports;
  } catch (err) {
    console.error("Error listing ports:", err);
    return [];
  }
});

// --- CONNECT TO PORT ---
ipcMain.handle("connect-port", async (event, comPath) => {
  if (port && port.isOpen) {
    console.log("Port already open. Closing first...");
    port.close();
  }

  console.log(`Connecting to ${comPath}...`);

  port = new SerialPort({
    path: comPath,
    baudRate: 115200, // Make sure this matches your Arduino code
    autoOpen: false, // We open manually to catch errors better
  });

  port.open((err) => {
    if (err) {
      console.error("Error opening port:", err.message);
      if (mainWindow) mainWindow.webContents.send("serial-error", err.message);
    } else {
      console.log("Port Connected Successfully!");
    }
  });

  // ATTACH PARSER (Fixes broken data chunks)
  const parser = port.pipe(new ReadlineParser({ delimiter: "\n" }));

  // --- DATA BROADCASTING (The Critical Part) ---
  parser.on("data", (line) => {
    const cleanLine = line.trim();

    // 1. Send to Main Dashboard
    if (mainWindow) {
      mainWindow.webContents.send("serial-data", cleanLine);
    }

    // 2. Send to Popup (if open)
    if (popupWindow) {
      popupWindow.webContents.send("serial-data", cleanLine);
    }
  });

  // Handle Disconnects
  port.on("close", () => {
    console.log("Port Closed");
    port = null;
  });

  port.on("error", (err) => {
    console.error("Serial Port Error:", err.message);
    if (mainWindow) mainWindow.webContents.send("serial-error", err.message);
  });
});

// --- DISCONNECT PORT ---
ipcMain.handle("disconnect-port", async () => {
  if (port && port.isOpen) {
    port.close();
    port = null;
    console.log("Port Disconnected by User");
  }
});

/* ======================================================
   3. APP LIFECYCLE
====================================================== */

// Quit when all windows are closed (Windows/Linux standard)
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createMainWindow();
  }
});