# Comportamento da equipe

Cada profissional recebe uma atividade inicial, uma semente e, quando aplicável, estações adjacentes ao longo de um corredor. O controlador alterna trabalho e pausas, evita voltar imediatamente à estação anterior quando existem outras opções e suspende a atividade na área de exclusão do braço robótico.

O modelo usa geometria dedicada e materiais compartilhados. Mudanças de pose são interpoladas por tempo e o ciclo de caminhada é parametrizado pela distância percorrida. Os perfis de qualidade limitam a quantidade de pessoas atualizadas. A rota depende de estações previamente posicionadas. Navegação global, resolução de colisões entre pessoas, rig GLB e cinemática inversa ficam pendentes.

A equipe da sala limpa usa um GLB texturizado de técnico, com rig e pesos acrescentados no projeto. As instâncias compartilham a malha-base de EPI, com ajuste de estatura e proporções, ferramentas e tarefas individuais. Durante a montagem, o operador prioriza o console e o responsável acompanha pela prancheta. O inspetor da plataforma interrompe sua atividade enquanto há manipulação de peças. O profissional em circulação escolhe estações do corredor. O modelo articulado procedural continua disponível como fallback de carregamento.
