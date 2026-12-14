const authConfig = window.PRSKIVE_SUPABASE;
window.prskiveClient = authConfig?.url && authConfig?.publishableKey && window.supabase
  ? window.supabase.createClient(authConfig.url, authConfig.publishableKey) : null;

document.addEventListener('DOMContentLoaded', async () => {
  const client = window.prskiveClient;
  const message = document.querySelector('#auth-message');
  if (!client) {
    message.textContent = '로그인 연결을 준비 중입니다.';
    document.querySelector('#auth-button').disabled = true;
    return;
  }
  document.querySelector('#auth-button').addEventListener('click', async () => {
    const { error } = await client.auth.signInWithOAuth({ provider: 'google',
      options: { redirectTo: location.origin + location.pathname } });
    if (error) message.textContent = error.message;
  });
  document.querySelector('#signout-button').addEventListener('click', async () => {
    const { error } = await client.auth.signOut();
    if (error) message.textContent = error.message;
  });
  client.auth.onAuthStateChange((_event, session) => {
    setTimeout(() => window.handleAuthState(session?.user || null), 0);
  });
  const { data: { session }, error } = await client.auth.getSession();
  if (error) message.textContent = error.message;
  else window.handleAuthState(session?.user || null);
});
