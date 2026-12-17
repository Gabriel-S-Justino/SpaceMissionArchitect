# Montagem modular

A montagem liga o catálogo, a lista de componentes instalados e as malhas da sonda pelo instanceId. A seleção no modelo ou na lista preserva esse identificador ao remover uma peça. A instalação continua sujeita a canInstall e a remoção a canRemove. O Zustand invalida a validação anterior quando os componentes mudam, e a tela deriva massa, energia e parâmetros científicos da configuração atual.

As posições ainda são produzidas automaticamente pelo sistema de montagem. Encaixe direcionado pelo jogador, arraste, rotação, desfazer/refazer e persistência espacial estão pendentes. Essas interações exigem que a configuração salve posições válidas e que centro de massa e envoltória da coifa usem as posições efetivas.
