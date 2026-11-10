const s=/^\+?[\d*#]{2,32}$/;function n(e){return s.test(e)}function t(e){chrome.runtime.sendMessage(e).catch(()=>{})}export{n as i,t as s};
