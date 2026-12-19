# Medições de referência: Lambert experimental

O commit `f1a6b3d` usa TypeScript em produção; `frontend/experiments/orbital` compara a busca da raiz de Lambert em TypeScript com uma versão Rust/WASM de laboratório. Nenhum binário WASM é distribuído na aplicação. Não há evidência nesta medição para habilitar o experimento em produção.

## Reprodução e resultados

Em 18/12/2026, em Linux x86-64, Ryzen 5 4500 (6 núcleos, 12 threads), Chrome 159.0.8154.58 e rustc 1.85.1, foi executado `node experiments/orbital/compare.cjs` a partir de `frontend`, com Chromium acessível por `E2E_CHROMIUM_PATH`. Veja os requisitos completos em [experiments/orbital/README.md](../frontend/experiments/orbital/README.md). O teste alterna as variantes, descarta 6 aquecimentos e registra 21 amostras por cenário, sem cache. Os percentis com apenas 21 amostras são indicativos e não caracterizam a cauda com precisão.

| Cenário | TS mediana / p95 | Rust/WASM mediana / p95 | Variação da mediana |
| --- | ---: | ---: | ---: |
| Júpiter direta | 9,9 / 10,1 ms | 11,3 / 11,5 ms | +14,1% de tempo |
| Júpiter assistida | 157,3 / 159,9 ms | 165,3 / 168,5 ms | +5,1% de tempo |

O experimento compila o módulo com `rustc -O`, produzindo 13.217 bytes nesta execução. O teste mede a construção da trajetória no navegador, com chamadas individuais ao WASM; exclui criação do Worker, compilação e inicialização do módulo, transferência de dados e carregamento. Não mede FPS, memória, CPU ou GPU; não compara SIMD nem threads. Outras máquinas, navegadores ou estratégias de processamento em lote podem produzir resultados diferentes.

O teste verificou sequência de segmentos e diferenças para tempo, periastro, inclinação, velocidade de chegada e delta-v de partida. Os maiores desvios desta execução foram 1,49 × 10⁻⁸ m no periastro, 6,07 × 10⁻⁶ m/s na velocidade de chegada e 3,91 × 10⁻⁷ m/s no delta-v de partida, dentro das tolerâncias implementadas pelo próprio benchmark. Isso não valida todas as janelas ou geometrias degeneradas. Compare também a rodada histórica e suas limitações no README do experimento.

## Perfil exploratório em Node

Na mesma máquina, Node 22.16.0 e bundle sem minificação, um perfil da construção de trajetórias registrou 5.265 amostras. Entre as amostras atribuídas diretamente às funções, `lambert` recebeu 30,1%, sua função `F` 21,1%, `stumpffC` 17,5%, `stumpffS` 14,0%, `searchEga` 6,6% e coleta de lixo 1,4%. São amostras de CPU, não medidas de tempo de navegador nem proporções de tempo de ponta a ponta; instrumentação, máquina e cenário influenciam o resultado. O bundle usado na rodada estava no estado anterior às alterações desta branch.

Para gerar outro perfil, execute a partir de `frontend`, após `npm ci`:

```sh
node --cpu-prof --cpu-prof-name=sma.cpuprofile experiments/orbital/profile.cjs
```

O arquivo `.cpuprofile` pode ser aberto nas ferramentas de desenvolvedor do Chromium. O script também imprime as amostras e estatísticas das duas trajetórias; usa 6 aquecimentos e 21 medições por caso. Não o execute junto de outros benchmarks caso queira reduzir interferência.

A decisão provisória de não promover o experimento atual está registrada em [ADR 0001](adr/0001-lambert-wasm.md).
