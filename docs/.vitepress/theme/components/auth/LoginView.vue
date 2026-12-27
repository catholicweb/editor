<script setup>
import { reactive, ref } from 'vue';
import { state, requestMagicLink, redeemLoginCode, DEFAULTS } from '../../lib/store.js';
import SessionScreen from './SessionScreen.vue';

// Remember a requested link: phones often reload the app while the user is in
// their mail app copying the code.
const PENDING = 'parroquiaEditor:pendingEmail';
function loadPending() {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING));
    return p && p.until > Date.now() ? p.email : '';
  } catch {
    return '';
  }
}
function savePending(email) {
  try {
    if (email) localStorage.setItem(PENDING, JSON.stringify({ email, until: Date.now() + 15 * 60 * 1000 }));
    else localStorage.removeItem(PENDING);
  } catch {
    /* ignore */
  }
}

const pending = loadPending();
const form = reactive({ email: pending, code: '' });

// True once a link has been requested: show the "revisa tu correo" panel.
const sent = ref(!!pending);

function back() {
  savePending('');
  form.code = '';
  state.error = '';
  sent.value = false;
}

async function submitCode() {
  const code = form.code.replace(/\D/g, '');
  if (code.length !== 6) {
    state.error = 'El código tiene 6 cifras.';
    return;
  }
  try {
    await redeemLoginCode({ ...DEFAULTS, email: form.email.trim(), code });
    savePending('');
  } catch {
    // error already set in the store
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function submit() {
  const email = form.email.trim();
  if (!EMAIL_RE.test(email)) {
    state.error = 'Introduce un correo válido.';
    return;
  }
  state.error = '';
  try {
    await requestMagicLink({ apiBase: DEFAULTS.apiBase, email });
    sent.value = true;
    savePending(email);
  } catch {
    // error already set in the store
  }
}
</script>

<template>
  <SessionScreen>
    <form v-if="!sent" class="login-card" @submit.prevent="submit">
      <h1>Editor de contenidos</h1>
      <p class="hint">
        Introduce tu correo y te enviaremos un enlace de acceso. Cada enlace es
        de un solo uso y caduca en unos minutos.
      </p>

      <label>
        Tu correo
        <input
          v-model="form.email"
          type="email"
          autocomplete="email"
          placeholder="editor@ejemplo.com"
          required
        />
      </label>

      <button type="submit" :disabled="state.loading">
        {{ state.loading ? 'Enviando…' : 'Enviarme el enlace de acceso' }}
      </button>

      <p v-if="state.error" class="error">{{ state.error }}</p>
    </form>

    <form v-else class="login-card" @submit.prevent="submitCode">
      <h1>Revisa tu correo</h1>
      <p class="hint">
        Si <strong>{{ form.email.trim() }}</strong> tiene acceso a algún sitio, recibirá
        un correo. Pulsa el enlace o escribe aquí el código de 6 cifras.
      </p>
      <label>
        Código
        <input v-model="form.code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="000000" />
      </label>
      <button type="submit" :disabled="state.loading">
        {{ state.loading ? 'Entrando…' : 'Entrar' }}
      </button>
      <button type="button" @click="back">Volver</button>
      <p v-if="state.error" class="error">{{ state.error }}</p>
    </form>
  </SessionScreen>
</template>

<style scoped>
.login-card {
  width: 100%;
  max-width: 420px;
  margin: auto; /* center the card in the SessionScreen flex column */
  background: var(--pe-panel);
  border: 1px solid var(--pe-border);
  border-radius: var(--pe-radius-lg);
  padding: 32px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  box-shadow: var(--pe-shadow-lg);
}
.login-card h1 {
  font-size: 22px;
  margin: 0;
  font-weight: 700;
}
.hint {
  font-size: 13px;
  color: var(--pe-muted);
  margin: 0 0 4px;
  line-height: 1.5;
}
label {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--pe-text);
}
input {
  font: inherit;
  font-weight: 400;
  font-size: 14px;
  padding: 10px 12px;
  border-radius: var(--pe-radius);
  border: 1px solid var(--pe-border);
  background: var(--pe-input-bg);
  color: var(--pe-text);
  transition: border-color var(--pe-transition), box-shadow var(--pe-transition);
}
input:focus,
input:focus-visible {
  outline: none;
  border-color: var(--pe-accent);
  box-shadow: var(--pe-ring);
}
button {
  margin-top: 8px;
  padding: 11px 14px;
  border-radius: var(--pe-radius);
  border: none;
  background: var(--pe-accent);
  color: white;
  font-weight: 600;
  font-size: 14px;
  cursor: pointer;
  transition: background var(--pe-transition), box-shadow var(--pe-transition), transform var(--pe-transition);
}
button:hover:not(:disabled) {
  background: var(--pe-accent-hover);
  box-shadow: var(--pe-shadow-sm);
}
button:active:not(:disabled) {
  transform: translateY(1px);
}
button:disabled {
  opacity: 0.6;
  cursor: default;
}
.error {
  color: var(--pe-danger);
  background: var(--pe-danger-soft);
  border: 1px solid var(--pe-danger-soft);
  border-radius: var(--pe-radius);
  font-size: 13px;
  margin: 0;
  padding: 9px 12px;
}
</style>
