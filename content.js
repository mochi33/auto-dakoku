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

// background.jsからのメッセージを受信
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'startAutoLogin') {
    console.log('自動ログインを開始します');
    startAutoLogin();
  } else if (message.action === 'startAutoClick') {
    console.log('自動クリックを開始します');
    startAutoClick();
  }
});

// 自動ログイン処理
async function startAutoLogin() {
  try {
    // ログイン情報を取得
    const credentials = await chrome.storage.local.get(['clientId', 'email', 'password']);

    if (!credentials.clientId || !credentials.email || !credentials.password) {
      console.error('ログイン情報が保存されていません');
      return;
    }

    // 自動ログイン実行中フラグを立てる
    await chrome.storage.local.set({ autoClickInProgress: true, clickStep: 0 });

    // フォームに入力
    const clientIdInput = document.getElementById('client_id');
    const emailInput = document.getElementById('email');
    const passwordInput = document.getElementById('password');

    if (clientIdInput && emailInput && passwordInput) {
      clientIdInput.value = credentials.clientId;
      emailInput.value = credentials.email;
      passwordInput.value = await CryptoUtils.decrypt(credentials.password);
      console.log('ログイン情報を入力しました');

      // ログインボタンを探してクリック
      // テキストが"ログイン"のbutton要素を探す
      const loginButton = Array.from(document.querySelectorAll('button')).find(
        btn => btn.textContent.trim() === 'ログイン'
      );

      if (loginButton) {
        // ページ遷移が発生する前にステップ1へ進むフラグを保存
        await chrome.storage.local.set({ clickStep: 1 });
        loginButton.click();
        console.log('ログインボタンをクリックしました');
      } else {
        console.error('ログインボタンが見つかりません');
        await chrome.storage.local.set({ autoClickInProgress: false });
      }
    } else {
      console.error('ログインフォームの要素が見つかりません');
      await chrome.storage.local.set({ autoClickInProgress: false });
    }
  } catch (error) {
    console.error('自動ログイン中にエラーが発生しました:', error);
    await chrome.storage.local.set({ autoClickInProgress: false });
  }
}

// ログイン後、打刻ページへ移動
async function navigateToAditPage() {
  try {
    // href="/m/work/accessrecord?_m=adit"の要素を探す
    const aditLink = document.querySelector('a[href="/m/work/accessrecord?_m=adit"]');

    if (aditLink) {
      // ページ遷移が発生する前にステップ2へ進むフラグを保存
      await chrome.storage.local.set({ clickStep: 2 });
      aditLink.click();
      console.log('打刻ページへのリンクをクリックしました');
    } else {
      console.error('打刻ページへのリンクが見つかりません');
      await chrome.storage.local.set({ autoClickInProgress: false });
    }
  } catch (error) {
    console.error('打刻ページへの移動中にエラーが発生しました:', error);
    await chrome.storage.local.set({ autoClickInProgress: false });
  }
}

async function startAutoClick() {
  try {
    // 最初のクリック: id="adit_item_6"
    const element = document.getElementById('adit_item_6');
    if (element) {
      // ページ遷移が発生する前にステップ3へ進むフラグを保存
      await chrome.storage.local.set({ clickStep: 3 });
      element.click();
      console.log('adit_item_6 をクリックしました');
    } else {
      console.error('要素 #adit_item_6 が見つかりません');
      await chrome.storage.local.set({ autoClickInProgress: false });
    }
  } catch (error) {
    console.error('自動クリック中にエラーが発生しました:', error);
    await chrome.storage.local.set({ autoClickInProgress: false });
  }
}

async function clickYesElement() {
  try {
    // 2番目のクリック: id="yes"（10秒ごとに要素を探す）
    await waitAndClickElement('yes', 10000);
    console.log('yes をクリックしました');
    console.log('自動クリックが完了しました');

    // 完了後、フラグをクリア
    await chrome.storage.local.set({ autoClickInProgress: false, clickStep: 0 });

    // background.jsに処理完了を通知（元のタブに戻すため）
    chrome.runtime.sendMessage({
      action: 'allTasksCompleted'
    });
    console.log('処理完了メッセージを送信しました');
  } catch (error) {
    console.error('yes要素のクリック中にエラーが発生しました:', error);
    await chrome.storage.local.set({ autoClickInProgress: false, clickStep: 0 });
  }
}

// 要素をクリックする関数
function clickElement(elementId) {
  return new Promise((resolve, reject) => {
    const element = document.getElementById(elementId);
    if (element) {
      element.click();
      resolve();
    } else {
      reject(new Error(`要素 #${elementId} が見つかりません`));
    }
  });
}

// 要素が表示されるまで待ってからクリックする関数
function waitAndClickElement(elementId, intervalMs = 10000, maxAttempts = 60) {
  return new Promise((resolve, reject) => {
    let attempts = 0;

    const intervalId = setInterval(() => {
      attempts++;
      console.log(`要素 #${elementId} を探しています... (試行 ${attempts}/${maxAttempts})`);

      const element = document.getElementById(elementId);
      if (element) {
        clearInterval(intervalId);
        element.click();
        console.log(`要素 #${elementId} をクリックしました`);
        resolve();
      } else if (attempts >= maxAttempts) {
        clearInterval(intervalId);
        reject(new Error(`要素 #${elementId} が見つかりませんでした (最大試行回数: ${maxAttempts})`));
      }
    }, intervalMs);
  });
}

// ページ読み込み完了時に自動的に実行するかチェック
(async () => {
  console.log('content.js が読み込まれました');

  // ストレージから状態を確認
  const result = await chrome.storage.local.get(['autoClickInProgress', 'clickStep']);

  if (result.autoClickInProgress) {
    switch (result.clickStep) {
      case 1:
        // ログイン後、打刻ページへ移動
        console.log('ステップ1: 打刻ページへ移動します');
        navigateToAditPage();
        break;
      case 2:
        // 打刻ページで adit_item_6 をクリック
        console.log('ステップ2: 打刻処理を開始します');
        startAutoClick();
        break;
      case 3:
        // yes 要素をクリック
        console.log('ステップ3: yes要素のクリックを開始します');
        clickYesElement();
        break;
    }
  }
})();
