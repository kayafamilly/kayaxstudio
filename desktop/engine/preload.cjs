const { contextBridge, ipcRenderer } = require("electron");
const context = process.argv.find((argument) => argument.startsWith("--kayax-context="))?.slice(16);

function subscribe(event, listener) {
  const callback = (_event, value) => listener(value);
  ipcRenderer.on(event, callback);
  return () => ipcRenderer.removeListener(event, callback);
}

if (context === "store") contextBridge.exposeInMainWorld("kaya", {
  action: (action, id, locale, deleteVoice) => ipcRenderer.invoke("store:action", action, id, locale, deleteVoice),
  progress: (listener) => subscribe("store:progress", listener),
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
  account: (locale) => ipcRenderer.invoke("agent:account", locale),
  accountClosed: (listener) => subscribe("account:closed", listener),
});

if (context === "voiceme") contextBridge.exposeInMainWorld("voiceMe", {
  invoke: (action, value) => ipcRenderer.invoke("voiceme:invoke", action, value),
  progress: (listener) => subscribe("voiceme:progress", listener),
});

if (context === "vibepdf") contextBridge.exposeInMainWorld("vibePdf", {
  save: (name, bytes) => ipcRenderer.invoke("vibepdf:save", name, bytes),
});
