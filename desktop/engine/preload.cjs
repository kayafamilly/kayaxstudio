const { contextBridge, ipcRenderer, webUtils } = require("electron");
const context = process.argv.find((argument) => argument.startsWith("--kayax-context="))?.slice(16);

function subscribe(event, listener) {
  const callback = (_event, value) => listener(value);
  ipcRenderer.on(event, callback);
  return () => ipcRenderer.removeListener(event, callback);
}

if (context === "store") contextBridge.exposeInMainWorld("kaya", {
  platform: process.platform,
  action: (action, id, locale, deleteVoice) => ipcRenderer.invoke("store:action", action, id, locale, deleteVoice),
  progress: (listener) => subscribe("store:progress", listener),
  appUpdate: (listener) => subscribe("store:app-update", listener),
  updateStatus: (listener) => {
    let received = false;
    let disposed = false;
    const remove = subscribe("store:update-status", (status) => {
      received = true;
      listener(status);
    });
    void ipcRenderer.invoke("store:action", "update-status").then((status) => {
      if (!received && !disposed) listener(status);
    }).catch(() => {});
    return () => { disposed = true; remove(); };
  },
  screen: (listener) => {
    const consume = () => {
      void ipcRenderer.invoke("store:action", "pending-screen").then(screen => {
        if (screen) listener(screen);
      }).catch(() => {});
    };
    const remove = subscribe("store:screen", consume);
    consume();
    return remove;
  },
  videoLaunchError: (listener) => {
    const consume = () => {
      void ipcRenderer.invoke("store:action", "video-launch-error").then(code => {
        if (code) listener(code);
      }).catch(() => {});
    };
    const remove = subscribe("store:video-launch-error", consume);
    consume();
    return remove;
  },
});

if (context === "vibetest") contextBridge.exposeInMainWorld("kayaAgent", {
  account: (locale, code) => ipcRenderer.invoke("agent:account", locale, code),
  saveReport: (text) => ipcRenderer.invoke("agent:save-report", text),
  accountClosed: (listener) => subscribe("account:closed", listener),
  onUpdateAvailable: (listener) => subscribe("agent:update-available", listener),
});

if (context === "voiceme") contextBridge.exposeInMainWorld("voiceMe", {
  invoke: (action, value) => ipcRenderer.invoke("voiceme:invoke", action, value),
  account: () => ipcRenderer.invoke("voiceme:account"),
  progress: (listener) => subscribe("voiceme:progress", listener),
  finalizing: (listener) => subscribe("voiceme:finalizing", listener),
  onUpdateAvailable: (listener) => subscribe("agent:update-available", listener),
});

if (context === "vibepdf") contextBridge.exposeInMainWorld("vibePdf", {
  save: (name, bytes) => ipcRenderer.invoke("vibepdf:save", name, bytes),
  account: (code) => ipcRenderer.invoke("vibepdf:account", code),
  accountClosed: (listener) => subscribe("account:closed", listener),
  onUpdateAvailable: (listener) => subscribe("agent:update-available", listener),
  files: {
    invoke: (action, value) => {
      if (action === "add") throw new Error("FORBIDDEN");
      return ipcRenderer.invoke("vibepdf:files", action, value);
    },
    drop: (files) => ipcRenderer.invoke("vibepdf:files", "add", files.map(file => webUtils.getPathForFile(file)).filter(Boolean)),
    progress: (listener) => subscribe("vibepdf:file-progress", listener),
  },
});
