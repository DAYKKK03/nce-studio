import { $, icon, tool, toast } from '../ui/studio.js';
import { practice, endPractice } from '../utils/study-state.js';

export function recorder(player, button, bar, onRecording) {
  let stream,
    recording,
    timer,
    clip,
    url,
    request = 0;
  const idle = button.innerHTML;
  const stopTracks = () => {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    if (timer) endPractice();
    clearInterval(timer);
    timer = null;
    button.innerHTML = idle;
    button.classList.remove('recording');
  };
  function close() {
    request++;
    if (recording?.state === 'recording') recording.stop();
    recording = null;
    stopTracks();
    clip?.pause();
    clip = null;
    if (url) URL.revokeObjectURL(url);
    url = null;
    bar.hidden = true;
    if (player.slice) player.pause();
  }
  function compare(blob, line) {
    url = URL.createObjectURL(blob);
    clip = new Audio(url);
    bar.innerHTML = `<button id="mine">${icon('Play', 15)} 听我的录音</button>
      <button id="native">${icon('Volume2', 16)} 听原音对比</button>
      <button id="redo">${icon('RotateCcw', 15)} 重录</button>${tool('dismiss', '关闭', 'X')}`;
    bar.hidden = false;
    onRecording();
    $('#mine').onclick = () => {
      player.pause();
      clip.currentTime = 0;
      clip.play().catch(() => toast('当前设备无法播放录音，请重录。'));
    };
    $('#native').onclick = () => player.replay(line);
    $('#redo').onclick = () => toggle(line);
    $('#dismiss').onclick = close;
  }
  async function toggle(line) {
    if (recording?.state === 'recording') {
      recording.stop();
      stopTracks();
      return;
    }
    close();
    player.pause();
    const id = request;
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error();
      const input = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (id !== request) {
        input.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = input;
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find((t) =>
        MediaRecorder.isTypeSupported?.(t)
      );
      const rec = new MediaRecorder(stream, mimeType ? { mimeType } : {});
      recording = rec;
      const chunks = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onstop = () => {
        if (request !== id) return;
        stopTracks();
        if (chunks.length)
          compare(new Blob(chunks, { type: rec.mimeType || chunks[0].type }), line);
        else toast('没有录到声音，请重录。');
      };
      rec.onerror = () => {
        close();
        toast('录音中断，请重试。');
      };
      rec.start();
      const started = Date.now();
      const update = () => {
        practice();
        button.textContent = '停止 ' + Math.floor((Date.now() - started) / 1000) + 's';
      };
      button.classList.add('recording');
      update();
      timer = setInterval(update, 500);
    } catch {
      close();
      toast('请通过 HTTPS 或 localhost 打开，并允许浏览器访问麦克风。');
    }
  }
  player.beforePlay = () => {
    if (recording?.state === 'recording' || (stream && !clip)) close();
    clip?.pause();
  };
  window.addEventListener('pagehide', close);
  return { toggle, close };
}
