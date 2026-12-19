# MastoSky Mobile (Capacitor)

Empacotamento isolado para **iOS** e **Android** que reutiliza diretamente `index.html`, `app.css`, `js/` e `brand/` da raiz do repositório. O core desktop/servidor (`app.py`) continua 100% independente de Node/npm.

## Pré-requisitos
- Node.js 20+ (`npm`)
- Para **iOS**: macOS com Xcode e CocoaPods
- Para **Android**: Android Studio e Android SDK

## Configuração inicial

```bash
cd mobile
npm install
npm run sync:web
```

### Adicionar plataformas (uma vez)

```bash
npm run cap:add:ios
npm run cap:add:android
```

### Sincronizar após alterar o frontend

```bash
npm run cap:sync
```

### Abrir nos IDEs nativos

```bash
npm run open:ios
npm run open:android
```

## Notas importantes
- **App ID (`capacitor.config.json`):** atualmente está definido como `app.mastosky.mobile`. Confirma/ajusta este identificador antes da primeira submissão à App Store ou Google Play.
- **Modo de API:** o frontend usa [js/api-adapter.js](../js/api-adapter.js).
  - Na fase de validação rápida, pode apontar para um servidor `app.py` em LAN/Tailscale através de `MastoSkyApiAdapter.setBaseUrl("http://...")`.
  - Na fase autónoma (`js/direct-api.js`), muda para `mode: "direct"` sem depender de qualquer servidor.
- A pasta `mobile/www/` é gerada automaticamente por `scripts/sync-web.mjs` e está ignorada no Git.
