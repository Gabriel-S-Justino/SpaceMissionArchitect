# Experimento orbital

A aplicação usa TypeScript em Worker para Júpiter. O experimento substitui apenas a busca da raiz de Lambert por Rust/WASM no bundle de comparação. A busca de assistência gravitacional e a montagem da trajetória continuam em TypeScript. Nenhum binário é distribuído no site.

No diretório frontend, com as dependências do projeto, Rust estável, esbuild e Playwright com Chromium disponíveis, execute

```sh
rustup target add wasm32-unknown-unknown
rustc --test experiments/orbital/core.rs -o /tmp/orbital-tests && /tmp/orbital-tests
node experiments/orbital/compare.cjs
```

E2E_CHROMIUM_PATH permite escolher o executável. O benchmark alterna as variantes em Chromium, descarta seis aquecimentos e mede 21 trajetórias sem cache por variante. Exclui inicialização do Worker e compilação do WASM. Confere a sequência de segmentos, o tempo de chegada, periastro, inclinação, velocidade de chegada e delta-v de partida.

| Júpiter | TS mediana / P95 (ms) | Com Rust mediana / P95 (ms) |
| --- | --- | --- |
| Direta | 17,7 / 21,4 | 17,2 / 22,7 |
| Assistida | 266,5 / 292,7 | 239,7 / 300,6 |

Rodada exploratória em Chromium 158, com outro teste de navegador em paralelo. Os resultados dependem da máquina e da carga. O ganho ficou abaixo da meta de 2× e o P95 aumentou. Manter experimental até validar mais janelas, navegadores e casos degenerados.
