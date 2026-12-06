export const firebaseConfig = Object.freeze({"apiKey": "AIzaSyCfKG9sivCtSp9vNv7z4rErj_LVSB_JdXc", "authDomain": "morning-meeting-test.firebaseapp.com", "projectId": "morning-meeting-test", "storageBucket": "morning-meeting-test.firebasestorage.app", "messagingSenderId": "989366112332", "appId": "1:989366112332:web:b5619f8f66599f035ae4e9"});
export const googleClientId = "989366112332-9n31ivh3ud3qv4ju9j9ho6qeg3bft1it.apps.googleusercontent.com";
const expectedPath = '/morning-meeting-test/';
if (location.origin !== 'https://pohanyeh.github.io' || !location.pathname.startsWith(expectedPath) || firebaseConfig.projectId !== 'morning-meeting-test' || firebaseConfig.authDomain !== 'morning-meeting-test.firebaseapp.com') {
  document.body.textContent = '環境設定錯誤：已停止 Firebase 初始化。';
  throw new Error('Environment mismatch');
}
const banner = document.createElement('div');
banner.textContent = '測試環境｜請勿輸入正式或病患資料';
banner.style.cssText = 'background:#92400e;color:white;text-align:center;padding:10px;font-weight:bold;position:sticky;top:0;z-index:9999';
document.body.prepend(banner);
