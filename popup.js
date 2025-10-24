// 暗号化/復号化ユーティリティ関数
class CryptoUtils {
  // 暗号化キーを生成または取得
  static async getKey() {
    const keyName = 'autoClickEncryptionKey';
    let key = await chrome.storage.local.get([keyName]);

    if (!key[keyName]) {
      // 新しいキーを生成
      const cryptoKey = await crypto.subtle.generateKey(
        { name: 'AES-GCM', length: 256 },
        true,
        ['encrypt', 'decrypt']
      );

      // キーをエクスポートして保存
      const exportedKey = await crypto.subtle.exportKey('raw', cryptoKey);
      const keyArray = new Uint8Array(exportedKey);
      const keyString = Array.from(keyArray).map(b => b.toString(16).padStart(2, '0')).join('');

      await chrome.storage.local.set({ [keyName]: keyString });
      return cryptoKey;
    } else {
      // 保存されたキーを復元
      const keyString = key[keyName];
      const keyArray = new Uint8Array(keyString.match(/.{2}/g).map(hex => parseInt(hex, 16)));
      return await crypto.subtle.importKey('raw', keyArray, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
    }
  }

  // テキストを暗号化
  static async encrypt(text) {
    if (!text) return text;

    try {
      const key = await this.getKey();
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const encodedText = new TextEncoder().encode(text);

      const encrypted = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: iv },
        key,
        encodedText
      );

      // IVと暗号化データを結合してBase64エンコード
      const combined = new Uint8Array(iv.length + encrypted.byteLength);
      combined.set(iv);
      combined.set(new Uint8Array(encrypted), iv.length);

      return btoa(String.fromCharCode.apply(null, combined));
    } catch (error) {
      console.error('暗号化エラー:', error);
      return text; // エラー時は元のテキストを返す
    }
  }

  // テキストを復号化
  static async decrypt(encryptedText) {
    if (!encryptedText) return encryptedText;

    try {
      const key = await this.getKey();
      const combined = new Uint8Array(atob(encryptedText).split('').map(c => c.charCodeAt(0)));

      const iv = combined.slice(0, 12);
      const encrypted = combined.slice(12);

      const decrypted = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: iv },
        key,
        encrypted
      );

      return new TextDecoder().decode(decrypted);
    } catch (error) {
      console.error('復号化エラー:', error);
      return encryptedText; // エラー時は元のテキストを返す
    }
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const clientIdInput = document.getElementById('client-id');
  const emailInput = document.getElementById('email');
  const passwordInput = document.getElementById('password');
  const timeInput = document.getElementById('scheduled-time');
  const executeBtn = document.getElementById('execute-btn');
  const cancelBtn = document.getElementById('cancel-btn');
  const statusDiv = document.getElementById('status');
  const toggleLoginBtn = document.getElementById('toggle-login-btn');
  const loginSettings = document.getElementById('login-settings');

  // 保存された設定を読み込む
  const result = await chrome.storage.local.get(['clientId', 'email', 'password', 'scheduledTime', 'isScheduled']);
  if (result.clientId) {
    clientIdInput.value = result.clientId;
  }
  if (result.email) {
    emailInput.value = result.email;
  }
  if (result.password) {
    passwordInput.value = await CryptoUtils.decrypt(result.password);
  }
  if (result.scheduledTime) {
    timeInput.value = result.scheduledTime;
  }
  if (result.isScheduled) {
    showScheduledStatus(result.scheduledTime);
  }

  // ログイン設定の表示/非表示を切り替え
  toggleLoginBtn.addEventListener('click', () => {
    loginSettings.classList.toggle('show');
    if (loginSettings.classList.contains('show')) {
      toggleLoginBtn.textContent = '▼ ログイン設定';
    } else {
      toggleLoginBtn.textContent = '▶ ログイン設定';
    }
  });

  // 入力フィールドの変更を監視して自動保存
  clientIdInput.addEventListener('input', async () => {
    await chrome.storage.local.set({ clientId: clientIdInput.value });
  });

  emailInput.addEventListener('input', async () => {
    await chrome.storage.local.set({ email: emailInput.value });
  });

  passwordInput.addEventListener('input', async () => {
    const encryptedPassword = await CryptoUtils.encrypt(passwordInput.value);
    await chrome.storage.local.set({ password: encryptedPassword });
  });

  timeInput.addEventListener('input', async () => {
    await chrome.storage.local.set({ scheduledTime: timeInput.value });
  });

  // 実行ボタンのクリックイベント
  executeBtn.addEventListener('click', async () => {
    const clientId = clientIdInput.value;
    const email = emailInput.value;
    const password = passwordInput.value;
    const selectedTime = timeInput.value;

    if (!selectedTime) {
      showStatus('時刻を設定してください', 'info');
      return;
    }

    if (!clientId || !email || !password) {
      showStatus('ログイン情報を全て入力してください', 'info');
      return;
    }

    // 設定した時刻のアラームを作成
    const [hours, minutes] = selectedTime.split(':').map(Number);
    const now = new Date();
    const scheduledDate = new Date();
    scheduledDate.setHours(hours, minutes, 0, 0);

    // 過去の時刻の場合は翌日に設定
    if (scheduledDate <= now) {
      scheduledDate.setDate(scheduledDate.getDate() + 1);
    }

    const delay = scheduledDate.getTime() - now.getTime();

    // アラームを設定
    await chrome.alarms.create('autoClickAlarm', {
      when: Date.now() + delay
    });

    // スケジュール状態を保存（他の項目は入力時に自動保存済み）
    await chrome.storage.local.set({
      isScheduled: true
    });

    // バックグラウンドスクリプトに通知
    chrome.runtime.sendMessage({
      action: 'scheduleTask',
      time: selectedTime
    });

    showScheduledStatus(selectedTime);
  });

  // キャンセルボタンのクリックイベント
  cancelBtn.addEventListener('click', async () => {
    // アラームをクリア
    await chrome.alarms.clear('autoClickAlarm');

    // 保存された設定をクリア
    await chrome.storage.local.set({
      isScheduled: false
    });

    // バックグラウンドスクリプトに通知
    chrome.runtime.sendMessage({
      action: 'cancelTask'
    });

    showStatus('スケジュールをキャンセルしました', 'info');
    executeBtn.style.display = 'block';
    cancelBtn.style.display = 'none';
  });

  function showStatus(message, type) {
    statusDiv.textContent = message;
    statusDiv.className = `status ${type}`;
    statusDiv.style.display = 'block';
  }

  function showScheduledStatus(time) {
    showStatus(`${time} に実行予定です`, 'success');
    executeBtn.style.display = 'none';
    cancelBtn.style.display = 'block';
  }
});
