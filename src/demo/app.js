// Pengganti "firebase/app" untuk mode demo (dipasang lewat alias Vite).
export function initializeApp(config, name = "[DEFAULT]") {
  return { name, options: config || {} };
}
