export const VOICE_TYPING_CSS = `
  button.voice-input{flex:none;display:grid;place-items:center;width:32px;padding:0;border:1.5px solid #594332;border-radius:8px;background:#fffdf3;-webkit-app-region:no-drag}
  .voice-input svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
`;

export const VOICE_TYPING_BUTTON = process.platform === 'win32'
  ? '<button class="voice-input" id="voice-input" type="button" aria-label="语音输入" title="语音输入（Win + H）"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11v1a7 7 0 0 0 14 0v-1M12 19v3m-3 0h6"/></svg></button>' : '';

// Shared by the two desktop composers. The system types into the existing field.
export const VOICE_TYPING_SCRIPT = `
  const mic = document.getElementById('voice-input');
  let openingVoiceInput = false;
  function syncVoiceInput() {
    if (mic) mic.disabled = input.disabled || openingVoiceInput;
  }
  if (mic) mic.onclick = async event => {
    if (!event.isTrusted || input.disabled || openingVoiceInput) return;
    input.focus();
    openingVoiceInput = true;
    syncVoiceInput();
    status.textContent = '正在打开 Windows 语音输入…';
    try {
      const result = await ipcRenderer.invoke('pet:startVoiceTyping');
      if (!input.disabled) status.textContent = result.ok ? '说完后可修改，再发送。' : result.error;
    } catch {
      if (!input.disabled) status.textContent = '请在输入框按 Win + H 打开语音输入。';
    } finally {
      openingVoiceInput = false;
      syncVoiceInput();
    }
  };
`;
