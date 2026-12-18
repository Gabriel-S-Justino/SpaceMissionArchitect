# Motor gráfico

O SceneManager usa AbstractEngine nas fábricas. Tenta WebGPU quando a API está disponível e recorre a WebGL 2 quando a inicialização falha ou demora mais que quatro segundos. Os backends usam superfícies HTML distintas para que uma tentativa com WebGPU não vincule o canvas do WebGL. Para reproduzir a rota WebGL 2, abra a aplicação com ?webgl2. O Babylon 7.54.3 usa seus compiladores GLSL padrão no caminho WebGPU. O modo WebGL 2 usa os shaders existentes. A compatibilidade de todos os shaders em WebGPU ainda requer execução em adaptador compatível.

A escolha de cena tem um identificador revalidado depois da preparação dos shaders. A desmontagem do App encerra o engine e remove o listener de resize. O renderizador continua limitado a 100 ms por tick de cena. O monitor de qualidade usa o intervalo real entre quadros, incluindo quedas abaixo de 10 FPS, e aciona os níveis alto, médio e baixo sem alterar os parâmetros físicos.

O cinturão principal usa três malhas irregulares reutilizadas por thin instances. A vista Sistema Solar usa uma população sintética semeada com semieixo de 2,1 a 3,3 UA e excentricidades limitadas para preservar essa faixa radial. Há dispersão de inclinação, fase e rotação. A época visual é J2000 e a posição usa um modelo kepleriano heliocêntrico. A escala didática amplia os raios para leitura. As amostras são decorativas e não afetam o voo. Ficam muito abaixo de um pixel em escala física.

Referências de direção e método: [SpaceEngine](https://spaceengine.org/) e [NASA GMAT](https://software.nasa.gov/software/GSC-19640-1).

## Troca de etapa

A vista anterior permanece visível durante a preparação da nova cena. Na troca, o último quadro se dissolve com uma aproximação leve enquanto a nova vista já está sendo desenhada. As câmeras gerais da plataforma interpolam posição, rotação e campo de visão ao mudar de enquadramento. A simulação da cena anterior fica suspensa durante a preparação. Se uma solicitação mais recente chegar, somente a cena correspondente a ela é exibida. A preferência por movimento reduzido elimina a duração da transição.
