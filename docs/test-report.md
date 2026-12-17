# Relatório de testes

| Verificação | Resultado |
|---|---|
| Frontend original | 131 testes em 11 arquivos passaram. |
| Frontend atualizado | 148 testes em 13 arquivos passaram. |
| TypeScript, ESLint e build Vite | Passaram. O Vite usou o carregador runner no Windows porque o esbuild não conseguia ler caminhos ancestrais no sandbox. |
| Pytest | 39 passaram usando SQLite isolado. A primeira tentativa apresentou 10 erros de preparação por acesso ao diretório temporário padrão; uma pasta temporária dedicada permitiu a execução. |
| Lançamento | Ignição e falha únicas antes da decolagem a 30, 60 e 144 FPS com aceleração de 1×, 5× e 20×, respectivamente. |
| Validação científica | 11 medições passaram. Consulte os cenários e erros da [validação científica](scientific-validation.md). |

O Chrome com SwiftShader confirmou a inicialização WebGL 2 e a rolagem por teclado a 740 × 270. A primeira execução revelou um botão fora do viewport na seleção de missão. A implementação passou a usar um painel rolável, e a execução seguinte alcançou o hangar. O teste em e2e/evolution.mjs passou também pelas perguntas manuais nos três níveis e pelo histórico do Mission Advisor. Há [captura do painel](evidence/verified/mission-advisor.png) e [captura do hangar](evidence/verified/hangar-atual.png).

A captura original seguiu da identificação à plataforma em uma missão de Júpiter. Consulte [capturas originais](evidence/before/), [capturas da revisão](evidence/after/) e [rolagem a 740 × 270](evidence/verified/inicio-rolado.png). No fluxo de voo, o Playwright confirmou identificação, seleção de missão, montagem de referência, escolha de lançador, planejamento, briefing, verificações, inserção orbital e entrada na operação da sonda. A execução foi interrompida após esse ponto. Consulte o [log](evidence/flight-log.txt) e a [captura da órbita](evidence/flight/08-orbita.png). A conclusão da campanha, a bateria visual completa, a aparência do cinturão em navegador e a renderização WebGPU permanecem sem aprovação registrada.

## Personagem, equipe e fidelidade visual

O Playwright em Chrome e WebGL 2 verificou a leitura do retrato, as perguntas de Lia nos três níveis, o carregamento das 11 instâncias articuladas de sala limpa, a referência Juno e a renderização dos seis lançadores com as alturas esperadas. [Capturas](evidence/crew-and-advisor/). As verificações de dimensões são da geometria visual e não constituem comparação com CAD.

TypeScript, ESLint e build Vite passaram. Uma execução simultânea ao Chrome atingiu o limite de cinco segundos em um cenário de trajetória para Júpiter. A repetição foi feita após fechar o navegador de teste.
A repetição confirmou 149 testes aprovados em 13 arquivos, com o cenário de Júpiter concluído em 767 ms.

As três famílias montáveis são verificadas no hangar por `frontend/e2e/mission-probes.mjs`, com capturas em [mission-probes](evidence/mission-probes/). Os testes unitários também avaliam a forma do barramento, a quantidade de asas e o encaixe das três famílias nas coifas. A suíte atingiu 152 testes aprovados.

A opção **Asas solares** mostra a configuração aberta no hangar. Ela é uma prévia gráfica e não altera a configuração de lançamento. O teste cobre a equipe com três modelos e as variações de uniforme.

## Detalhamento e movimento do hangar

A ponte rolante tem moitão, proteção de sala limpa, cabos, travessa e lingas. A carga animada é uma estrutura de demonstração em berço. O pórtico móvel, os contentores e a estrutura de ventilação usam grupos de instâncias. A plataforma de tesoura recebe pistões, pinos, rodas e comando. Os braços têm juntas com flanges, tampas de manutenção, conduítes e sensor no punho. [Sala de integração JPL High Bay 1](https://www.jpl.nasa.gov/images/pia23519-high-bay-1-in-jpls-spacecraft-assembly-facility/) · [Operação de içamento da NASA](https://science.nasa.gov/image-detail/pia26382-lifting-the-lid/).

A prévia das asas tem curso gradual e as juntas se movem em sequência. Uma nova operação de montagem espera a prévia recolher as asas e a abertura espera o retorno dos braços. A verificação foi executada no Chromium, com captura em [abertura](evidence/hangar-motion/abertura-em-curso.png) e [ponte rolante](evidence/hangar-motion/ponte-rolante.png). TypeScript, ESLint, build e 152 testes passaram.
