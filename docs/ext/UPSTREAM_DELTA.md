# Upstream Delta Manifest — Frontend (`espam/inatrace-frontend`)

Lista cerrada de los 4 archivos del núcleo de AgStack autorizados en `agstack_ec` / `ESPAM main`
(más `package-lock.json` reconciliado automáticamente por `scripts/ext/sync-upstream.sh`).

# Formato: `<ruta-relativa> | <motivo>`
src/app/app.module.ts | Importar ExtCoreModule antes de AppRoutingModule (sin tocar app-routing.module.ts)
src/app/company/company-common/company-left-panel/company-left-panel.component.html | 1 línea <li id="ext-company-nav-slot"></li> antes de </ul> para enlaces dinámicos de ext
src/app/company/company-stock/stock-deliveries/stock-deliveries-routing.module.ts | Redirigir rutas new/update de entrega hacia ExtStockDeliveryDetailsComponent
package.json | Hook scripts/ext/merge-locales.js + @superset-ui/embedded-sdk + keycloak-js (0 paquetes @nx/*)
package-lock.json | Lockfile npm reconciliado automáticamente en cada sync upstream
