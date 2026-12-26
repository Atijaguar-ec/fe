# Forked Source Files — Frontend (`espam/inatrace-frontend`)

Archivos cuya plantilla o contrato sirve de base a un componente extendido en `src/app/ext/`.
`scripts/ext/check-forked-sources.sh` verifica que su hash blob en el core no cambie sin revisión.

# Formato: `<git-blob-sha1>\t<ruta-core>\t<ruta-copia-ext>`
ed3d9775fcfe0d4346ca8d93c026816ee5d40520	src/app/company/company-stock/stock-core/stock-delivery-details/stock-delivery-details.component.html	src/app/ext/stock-delivery/ext-stock-delivery-details.component.html
16821c604e1fe46dff0196f433252b74c8290d77	src/app/company/company-stock/stock-core/stock-delivery-details/stock-delivery-details.component.ts	src/app/ext/stock-delivery/ext-stock-delivery-details.component.ts
