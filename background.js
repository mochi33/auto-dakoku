// アラームが発火した時の処理
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'autoClickAlarm') {
    console.log('アラームが発火しました');

    // 現在のアクティブなタブを取得して保存
    const [currentTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (currentTab) {
      await chrome.storage.local.set({ originalTabId: currentTab.id });
      console.log('元のタブIDを保存しました:', currentTab.id);
    }

    // ログインページを開く
    const tab = await chrome.tabs.create({
      url: 'https://ssl.jobcan.jp/login/mb-employee',
      active: true
    });

    // ページが読み込まれるのを待つ
    chrome.tabs.onUpdated.addListener(function listener(tabId, info) {
      if (tabId === tab.id && info.status === 'complete') {
        // リスナーを削除
        chrome.tabs.onUpdated.removeListener(listener);

        // content scriptにメッセージを送信して自動ログインを開始
        chrome.tabs.sendMessage(tab.id, {
          action: 'startAutoLogin'
        });

        console.log('自動ログイン開始メッセージを送信しました');
      }
    });

    // スケジュール完了後、設定をクリア
    await chrome.storage.local.set({
      isScheduled: false
    });
  }
});

// popup.jsやcontent.jsからのメッセージを受信
chrome.runtime.onMessage.addListener(async (message, sender, sendResponse) => {
  if (message.action === 'scheduleTask') {
    console.log(`タスクをスケジュールしました: ${message.time}`);
  } else if (message.action === 'cancelTask') {
    console.log('タスクをキャンセルしました');
  } else if (message.action === 'allTasksCompleted') {
    console.log('全ての処理が完了しました。元のタブに戻ります。');

    // 元のタブIDを取得
    const result = await chrome.storage.local.get(['originalTabId']);
    if (result.originalTabId) {
      try {
        // 元のタブをアクティブにする
        await chrome.tabs.update(result.originalTabId, { active: true });
        console.log('元のタブに戻りました:', result.originalTabId);

        // 作業用タブを閉じる（送信元のタブ）
        if (sender.tab && sender.tab.id) {
          await chrome.tabs.remove(sender.tab.id);
          console.log('作業用タブを閉じました');
        }

        // 保存したタブIDをクリア
        await chrome.storage.local.remove('originalTabId');
      } catch (error) {
        console.error('タブの切り替えに失敗しました:', error);
      }
    }
  }
});

// 拡張機能のインストール時やアップデート時の処理
chrome.runtime.onInstalled.addListener(() => {
  console.log('Auto Click Scheduler がインストールされました');
});
