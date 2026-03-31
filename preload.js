const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("api", {
  listPorts: () => ipcRenderer.invoke("list-ports"),
  connectPort: (path) => ipcRenderer.invoke("connect-port", path),
  
  // THIS LINE IS CRITICAL FOR THE BUTTON:
  openPopup: () => ipcRenderer.invoke("open-popup"),

  onSerialData: (callback) => ipcRenderer.on("serial-data", (_, v) => callback(v))
});