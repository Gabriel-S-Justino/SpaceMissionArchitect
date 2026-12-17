# Animação e sincronização do lançamento

O registro do motor de ascensão fornece o evento de ignição. O controlador avalia a falha de ignição dentro do laço de passos físicos, antes que o acelerador temporal possa atravessar o limiar e decolar. A ignição superior é registrada no primeiro passo com empuxo positivo após a separação.

A cena continua lendo a pressão do ambiente e agora normaliza a intensidade da pluma pelo empuxo nominal dos estágios ativos na pressão corrente, incluindo queima paralela. A nova janela após scrub carrega uma cena nova, limpando estado de câmera, estruturas de plataforma e efeitos do voo anterior.

Os detritos ainda começam no estado que a cena recebe no quadro que consome a separação. Uma evolução posterior deve interpolar ou transportar os estados no instante exato do evento para remover o erro visual em altas compressões de tempo.
