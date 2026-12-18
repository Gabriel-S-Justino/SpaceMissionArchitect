# Montagem modular

A montagem liga o catálogo, a lista de componentes instalados e as malhas da sonda pelo instanceId. A seleção no modelo ou na lista preserva esse identificador ao remover uma peça. A instalação continua sujeita a canInstall e a remoção a canRemove. O Zustand invalida a validação anterior quando os componentes mudam, e a tela deriva massa, energia e parâmetros científicos da configuração atual.

As posições ainda são produzidas automaticamente pelo sistema de montagem. Encaixe direcionado pelo jogador, arraste, rotação, desfazer/refazer e persistência espacial estão pendentes. Essas interações exigem que a configuração salve posições válidas e que centro de massa e envoltória da coifa usem as posições efetivas.

## Posições de montagem

As famílias Landsat, LRO e Juno reservam células nas faces de instrumentos e eletrônica. O modelo verifica a extensão real da malha na célula ao instalar e reposicionar. A escala visual pode ser ajustada à célula e à envoltória de lançamento. A massa, a potência e os demais atributos continuam vindo do catálogo.

Instalações solares distintas usam faixas separadas nas dobradiças, com a largura de cada faixa respeitada durante a abertura. O hangar aplica as alterações pendentes com as asas recolhidas e os braços livres. Alterações em lote são reconciliadas como um conjunto. Na plataforma, o teste de coifa inclui o compartimento integrado da Starship.
