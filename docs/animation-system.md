# Animação e sincronização do lançamento

O registro do motor de ascensão fornece o evento de ignição. O controlador avalia a falha de ignição dentro do laço de passos físicos, antes que o acelerador temporal possa atravessar o limiar e decolar. A ignição superior é registrada no primeiro passo com empuxo positivo após a separação.

A cena continua lendo a pressão do ambiente e agora normaliza a intensidade da pluma pelo empuxo nominal dos estágios ativos na pressão corrente, incluindo queima paralela. A nova janela após scrub carrega uma cena nova, limpando estado de câmera, estruturas de plataforma e efeitos do voo anterior.

Os detritos ainda começam no estado que a cena recebe no quadro que consome a separação. Uma evolução posterior deve interpolar ou transportar os estados no instante exato do evento para remover o erro visual em altas compressões de tempo.

## Transições de ambientes em tempo real

A navegação deixa de capturar o último quadro do canvas. O `SceneManager` prepara o destino e
aguarda os recursos rastreados pelo Babylon.js; o `SceneTransitionDirector` renderiza uma câmera
de saída, uma cena de ligação em 3D e uma câmera de entrada. As cenas de ligação têm geometria
própria (corredores, portões móveis, área industrial, transporte do veículo selecionado e
terminal de controle); são percursos cinematográficos compactos, não uma planta georreferenciada
de uma base espacial. Escurecimentos breves ocultam apenas os limites entre referenciais locais.
O portão da sala limpa abre na própria cena durante o percurso. Uma mudança de representação
(planejamento) é mostrada como acesso ao centro de controle, não como deslocamento físico da sonda.

Há um único Engine, um único render loop e uma única cena renderizada por quadro. O percurso
intermediário e as câmeras temporárias são descartados ao terminar ou cancelar. Requisições
superadas não assumem o canvas; o destino é preparado com os componentes e modelos atuais antes da
revelação. O usuário pode pular a sequência e a preferência `prefers-reduced-motion` desativa
o percurso. Durante a preparação/trânsito o HUD não aceita comandos involuntários.

### Passagem à órbita

A ascensão já altera céu, névoa e terreno conforme a altitude. Ao concluir o lançamento, o
controlador continua fornecendo os parâmetros físicos de inserção; o tempo já percorrido no
costeio visual, o enquadramento e a fração de abertura da sonda são transferidos à cena orbital.
O offset da câmera é convertido para a base radial/tangencial/normal e reconstruído no novo
referencial, com limites para câmeras remotas ou embarcadas. A vista permanece junto à sonda,
depois abre progressivamente para a trajetória. Ao alterar o foco entre escalas muito diferentes,
o zoom e a panorâmica são coordenados para evitar cruzar o planeta com a câmera em escala local.

Não é um modelo geográfico contínuo entre a plataforma terrestre e a efeméride heliocêntrica:
a trajetória orbital continua baseada no modelo existente de inserção/efemérides e os percursos
terrestres usam tempo comprimido. As etapas 'flight' e 'science' compartilham a mesma cena e
continuam a propagação, sem reconstruir a sonda.

### Validação

- `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`
- `npm run test:e2e:transitions` (Chromium, movimento real, descarte, cancelamento, redução de movimento)
- `npm run test:e2e` (fluxo integral da missão); `E2E_CHROMIUM_PATH` permite um Chromium instalado no ambiente.

### Confinamento e colisão da câmera

O `cameraSafety.ts` restringe câmeras orbitais de ambientes terrestres locais ao envelope do
prédio ou do piso, depois da atualização dos inputs e antes da renderização. O hangar de sondas,
o de lançadores e o briefing usam o mesmo mecanismo; o diretor também aplica a restrição ao
movimentar e restaurar a câmera. O enquadramento do lançador aumenta o campo de visão quando
não é possível recuar sem atravessar paredes. O hangar possui parede traseira e teto explícitos.

O transporte percorre a faixa livre entre fachadas e anexos. O detector verifica o segmento entre
quadros contra caixas delimitadoras expandidas de estruturas estáticas e elementos móveis, evitando
que uma câmera atravesse uma parede fina em baixa taxa de quadros. São limites conservadores de
geometria, não simulação física de colisão com cada peça ou pessoa. As vistas exteriores e orbitais
não recebem limites de ambientes internos. Os testes exercitam todos os lançadores, rota/reverso,
18.018 amostras de percurso e alterações extremas de alvo, rotação e zoom.

### Integração das sondas

As configurações de referência usam estações por face e por instância, sem redução de escala
dos nós dos componentes ou das asas. As dobradiças abrem em fase para evitar que as folhas
retornem sobre o chassi. Nas combinações personalizadas sem estação específica permanece o
encaixe adaptativo por células. As dimensões dos modelos são aproximações visuais.

Para repetir a auditoria de superfícies em Linux, a partir de frontend, após npm ci,
instale numpy e python-fcl==0.7.0.11 num ambiente virtual e execute
`python scripts/mechanical.py`. O teste usa 41 estados de abertura por sonda,
exige contato em até 0,01 mm com a estrutura (cofre para a antena joviana) e
folga mínima de 0,5 mm entre equipamentos independentes. Mantas são materiais.
A medição entre malhas não certifica a resistência, as linhas de visada, o movimento
contínuo entre amostras ou a ausência de interferências internas a um mesmo componente.
