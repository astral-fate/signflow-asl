// Clicking the icon gives SignFlow access to this one tab and opens the side panel. Nothing runs before that click.
chrome.runtime.onInstalled.addListener(() => chrome.contextMenus.create({ id: "sign", title: "Sign this with SignFlow", contexts: ["selection"] }));
chrome.action.onClicked.addListener(tab => { chrome.sidePanel.open({ tabId: tab.id }); chrome.storage.session.set({ tab: tab.id }); });
chrome.contextMenus.onClicked.addListener((info, tab) => { chrome.sidePanel.open({ tabId: tab.id }); chrome.storage.session.set({ tab: tab.id, ask: { text: info.selectionText.slice(0, 500), at: Date.now() } }); });
