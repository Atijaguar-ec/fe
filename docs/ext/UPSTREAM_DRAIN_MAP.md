# Upstream Drain Map — Frontend (`espam/inatrace-frontend`)

Registro de convergencia con PRs oficiales de `agstack/inatrace-frontend`.

| ID | Alcance | Referencia upstream | Acción en `ESPAM main` |
|---|---|---|---|
| U-FE-01 | MapLibre sin API keys (`MAP_PROVIDER=maplibre` / `window.env.mapProvider='maplibre'`) | `agstack/inatrace-frontend#94` (`8c904557`) | Pre-adoptado con verificación exacta de blob SHA-1 en `docs/ext/PRE_ADOPTED_UPSTREAM_PRS.tsv`; drenar entrada automáticamente al fusionarse en `vendor/agstack`. |
| U-FE-02 | Cliente API reproducible (`api-contract/openapi.json`) | `agstack/inatrace-frontend#81` | No regenerar `src/api/`; mantener cliente propio en `src/app/ext/api/` y absorber `fe#81` al fusionarse. |
| U-FE-03 | Ordenamiento de instalaciones (`Facility.displayOrder`) | `agstack/inatrace-frontend#80` | Absorber directo desde upstream sin portar código 2.x. |
| U-FE-04 | Vista Whisp por parcela | `contrib/plot-whisp-panel` | Retirar `src/app/ext/whisp/` cuando AgStack incorpore el panel en `v3.1+`. |
