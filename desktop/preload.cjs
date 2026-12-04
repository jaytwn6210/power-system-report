const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desktopAPI", Object.freeze({
  saveProject: (payload) => ipcRenderer.invoke("project:save", payload),
  printReport: () => ipcRenderer.invoke("report:print"),
  getUpdateState: () => ipcRenderer.invoke("update:get-state"),
  updateAction: (action) => ipcRenderer.invoke("update:action", action),
  closeApp: () => ipcRenderer.invoke("app:close"),
  onUpdateState: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on("update:state", listener);
    return () => ipcRenderer.removeListener("update:state", listener);
  },
}));
