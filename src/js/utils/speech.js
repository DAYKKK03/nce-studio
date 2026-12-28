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
