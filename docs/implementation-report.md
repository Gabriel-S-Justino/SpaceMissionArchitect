# Auditoria e evolução incremental

Base auditada: a628ce275b790bf1bb910189041cd82935f5bd50 (Main). O diretório de trabalho inicial continha somente um Git vazio. O checkout foi baixado para a pasta SpaceMissionArchitect dentro dele.

| Prioridade | Achado e causa | Critério |
|---|---|---|
| Alta | Tela inicial centralizada por transformação dentro de área recortada; altura pequena escondia conteúdo. | Formulário e atribuição alcançáveis por rolagem e teclado; movimento reduzido respeitado. |
| Alta | A ignição era registrada pelo controlador e pelo simulador; falha testada uma vez por quadro; reacendimento superior anunciado antecipadamente. | Um registro por acionamento; falha antes da decolagem em todos os ritmos testados. |
| Alta | Cena pronta tardiamente podia substituir a atual; o teste de WebGL criava outro contexto. | Somente o pedido mais recente ativa cena; seleção pelo contexto real. |
| Média | A seleção 3D descartava a identidade da instância; a remoção escolhia a última cópia. | Uma seleção válida remove exatamente o componente escolhido. |
| Média | Técnicos repetiam poses e caminhada pré-programadas. | Alternância reprodutível de atividades e respeito à área de trabalho do equipamento. |
| Média | Foguetes com propulsores laterais inferiam número de bocais do núcleo a partir do índice do estágio. | Bocais do núcleo coerentes com a família visual do veículo. |

A SPA React 18/Vite usa Zustand para campanha, configuração, validação e persistência. O motor Babylon.js 7.54.3 usa controladores de cena, GLB e geometria procedural. A física TypeScript usa catálogos JSON e integra a subida com RK4 em passo fixo. Órbitas operacionais usam soluções de Kepler, Lambert e cônicas ajustadas. O backend FastAPI/SQLAlchemy replica as regras críticas usando os mesmos vetores de teste e permite campanha local quando indisponível.

Esta rodada mantém a arquitetura e as dependências. Implementações e limites estão descritos nos documentos de [gráficos](graphics-engine.md), [animação](animation-system.md), [equipe](npc-behavior.md), [montagem](assembly-system.md), [assistente](mission-advisor.md) e [validação científica](scientific-validation.md). O [relatório de testes](test-report.md) descreve a evidência disponível.

Pendências para os critérios amplos do pedido: modelos humanos com rig e biblioteca de animações, colisão e navegação dinâmica entre vários agentes, reautoria das sondas e hangares com ativos de maior fidelidade, arrastar e encaixar com transformações e restrições validadas pelo catálogo, reposicionamento, desfazer/refazer, verificação completa de todas as câmeras e separações em navegador, paridade visual em WebGPU, benchmarks de hardware e validação externa no GMAT.

## Arquivos de implementação

- Motor gráfico e cenas: frontend/src/engine/core/SceneManager.ts, frontend/src/engine/scenes/{asteroidBelt,environment,integrationHall,launchPadScene,orbitScene,otherScenes,probeHangarScene}.ts.
- Entidades e simulação: frontend/src/engine/entities/{crewBehavior,humans,rocketModel}.ts, frontend/src/engine/physics/ascent.ts e frontend/src/engine/simulation/launchController.ts.
- Interface: frontend/src/app/App.tsx, frontend/src/features/advisor/, frontend/src/features/{launch-control,launch-vehicles,missions,player,simulation,spacecraft}/ e frontend/src/styles/global.scss.
- Verificação: frontend/e2e/evolution.mjs, frontend/src/engine/__tests__/{evolution,scientific-reference}.test.ts e docs/evidence/.
