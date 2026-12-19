# ADR 0001 — Manter Lambert WASM fora de produção por enquanto

**Estado:** aceita como decisão provisória em 18/12/2026.

## Contexto e problema

O planejamento interplanetário resolve o problema de Lambert repetidamente. Um experimento compila em WASM a busca da raiz, enquanto a montagem da trajetória e a busca de assistência permanecem em TypeScript. A fronteira entre linguagens é atravessada por chamada ao solver. O objetivo é reduzir tempo sem comprometer a fidelidade numérica ou a disponibilidade do simulador.

## Alternativas e evidências

Foram consideradas a manutenção do TypeScript atual, a substituição da raiz pelo experimento WASM e uma migração mais ampla ou em lote. Na medição pareada registrada em [performance-benchmarks.md](../performance-benchmarks.md), o experimento WASM foi mais lento para os dois cenários ensaiados. O perfil exploratório Node identifica Lambert e as funções de Stumpff como relevantes, mas não determina o custo na aplicação inteira. Não há comparação suficiente para processamento em lote, SIMD, threads ou GPU. A equivalência medida cobre apenas os campos e entradas do benchmark.

## Decisão e justificativa

Manter o solver TypeScript e o Worker existente em produção, preservando o experimento para novas medições. Não promover um módulo WASM mais lento nessa amostra nem inferir que outras decomposições Rust/WASM também seriam mais lentas. Revisitar a decisão após implementar um candidato em lote e compará-lo com o custo de inicialização, comunicação e precisão incluídos.

## Consequências e limitações

O build de produção permanece sem núcleo WASM e não recebe eventual benefício de uma migração mais ampla. O fallback síncrono do Worker continua podendo bloquear a interface. As amostras atuais são poucas, em uma máquina e navegador; não provam compatibilidade universal nem desempenho de outras arquiteturas. A reversão consiste em adotar um candidato somente após testes de equivalência, fallback e benchmarks representativos, atualizando esta decisão e a documentação.
