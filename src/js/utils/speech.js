export function readAloud(text, onError) {
  const synth = window.speechSynthesis;
  if (!synth || !window.SpeechSynthesisUtterance) return onError('当前浏览器不支持朗读。');
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-US';
  utterance.onerror = (e) => {
    if (!['canceled', 'interrupted'].includes(e.error))
      onError('暂时无法朗读，请检查设备语音设置。');
  };
  synth.speak(utterance);
}

export function dictate(input, button, notify) {
  let active;
  function stop() {
    const rec = active;
    active = null;
    rec?.abort();
    button.setAttribute('aria-pressed', 'false');
  }
  button.onclick = () => {
    if (active) return stop();
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) return notify('当前浏览器不支持语音输入，请使用键盘。');
    try {
      window.speechSynthesis?.cancel();
      const rec = (active = new Recognition());
      const prefix = input.value.trim();
      rec.lang = 'en-US';
      rec.interimResults = true;
      rec.onresult = (e) => {
        if (active !== rec) return;
        input.value = [prefix, ...Array.from(e.results, (r) => r[0].transcript)].join(' ').trim();
        input.dispatchEvent(new Event('input', { bubbles: true }));
      };
      rec.onend = () => {
        if (active === rec) {
          active = null;
          button.setAttribute('aria-pressed', 'false');
        }
      };
      rec.onerror = () => {
        if (active === rec) notify('无法识别，请检查麦克风权限或改用键盘。');
      };
      button.setAttribute('aria-pressed', 'true');
      rec.start();
    } catch {
      stop();
      notify('无法启动语音输入，请使用键盘。');
    }
  };
  return stop;
}
