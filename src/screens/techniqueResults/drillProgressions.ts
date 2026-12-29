export type ProgressionKey = 'primary' | 'secondary' | 'tertiary' | 'final'

export type ProgressionText = { summary: string; focus: string[] }

export type ProgressionCopy = { en: ProgressionText; es: ProgressionText }

/** Only the progressions listed for a shot are shown in the drill. */
export const DRILL_PROGRESSIONS: Record<string, Partial<Record<ProgressionKey, ProgressionCopy>>> = {
  'bandeja': {
    primary: {
      en: { summary: "Stepping back sideways without a racket, loading the right leg and catching the ball at the impact point with the left hand close by.", focus: ["Load the right leg.", "Catch the ball at the impact point."] },
      es: { summary: "Retroceso de lado sin pala, cargando el peso en la pierna derecha y cogiendo la bola en el punto de impacto con la mano izquierda cerca.", focus: ["Carga el peso en la pierna derecha.", "Coge la bola en el punto de impacto."] },
    },
    secondary: {
      en: { summary: "Stepping back sideways without a ball: load the right leg, shift weight forward, impact at head height and rotate the hips.", focus: ["Shift your weight forward.", "Impact at head height and rotate the hips."] },
      es: { summary: "Retroceso de lado sin bola: carga en la pierna derecha, traslado del peso hacia delante, impacto a la altura de la cabeza y rotación de cadera.", focus: ["Traslada el peso hacia delante.", "Impacta a la altura de la cabeza y rota la cadera."] },
    },
    tertiary: {
      en: { summary: "From mid-court, without stepping back, wait for the ball and hit it in front.", focus: ["Wait for the ball at mid-court.", "Hit the ball in front."] },
      es: { summary: "Desde media pista, sin retroceder, se espera la bola y se impacta por delante.", focus: ["Espera la bola en media pista.", "Impacta la bola por delante."] },
    },
    final: {
      en: { summary: "From the net: step back sideways, racket up, elbow at 90 degrees, continental grip and weight from back to front.", focus: ["Racket up and elbow at 90 degrees.", "Move your weight from back to front."] },
      es: { summary: "Desde la red: retroceso de lado, pala arriba, codo a 90 grados, empuñadura continental y peso de atrás hacia delante.", focus: ["Pala arriba y codo a 90 grados.", "Lleva el peso de atrás hacia delante."] },
    },
  },
  'remate-plano': {
    primary: {
      en: { summary: "Look for a high impact point, feeling the ball up and in front.", focus: ["Find a high impact point.", "Feel the ball up and in front."] },
      es: { summary: "Buscar un punto de impacto alto, sintiendo la bola arriba y delante.", focus: ["Busca un punto de impacto alto.", "Siente la bola arriba y delante."] },
    },
    secondary: {
      en: { summary: "Starting about 4 metres from the back glass and moving towards the net, body sideways, impact in front and a flat finish.", focus: ["Keep your body sideways.", "Impact in front with a flat finish."] },
      es: { summary: "Empezando a unos 4 metros del cristal y acercándose a la red, cuerpo de lado, impacto delante y terminación plana.", focus: ["Mantén el cuerpo de lado.", "Impacta delante con una terminación plana."] },
    },
    tertiary: {
      en: { summary: "In slow motion: racket behind the head, load the right leg and shift weight forward, shoulders turning from right to left.", focus: ["Load the right leg and shift forward.", "Turn the shoulders from right to left."] },
      es: { summary: "A cámara lenta: pala detrás de la cabeza, carga en la pierna derecha y traslado del peso, con hombros de lado de derecha a izquierda.", focus: ["Carga la pierna derecha y traslada el peso.", "Gira los hombros de derecha a izquierda."] },
    },
    final: {
      en: { summary: "Slow-motion detail of the flat smash finish.", focus: ["Focus on the finish.", "Keep the finish flat."] },
      es: { summary: "Detalle a cámara lenta de la terminación del remate plano.", focus: ["Céntrate en la terminación.", "Mantén la terminación plana."] },
    },
  },
  'remate-liftado': {
    primary: {
      en: { summary: "Without a ball and sideways, racket hidden behind the head; rehearse brushing up the ball without pronating the arm.", focus: ["Hide the racket behind the head.", "Brush up without pronating the arm."] },
      es: { summary: "Sin bola y de lado, pala escondida detrás de la cabeza; ensayar el gesto de cepillar la bola hacia arriba sin pronar el brazo.", focus: ["Esconde la pala detrás de la cabeza.", "Cepilla hacia arriba sin pronar el brazo."] },
    },
    secondary: {
      en: { summary: "With a fed ball from mid-court, hit up and in front, letting the racket wrap the ball forward.", focus: ["Hit up and in front.", "Let the racket wrap the ball forward."] },
      es: { summary: "Con bola lanzada desde media pista, impactar arriba y delante dejando que la pala envuelva la bola hacia delante.", focus: ["Impacta arriba y delante.", "Deja que la pala envuelva la bola hacia delante."] },
    },
    final: {
      en: { summary: "The racket comes from behind the head and, without pronating, wraps over the ball so it spins forward and climbs the glass.", focus: ["Wrap over the ball without pronating.", "Make the ball spin forward."] },
      es: { summary: "La pala sale desde detrás de la cabeza y, sin pronar, envuelve la bola por encima para que gire hacia delante y trepe en el cristal.", focus: ["Envuelve la bola por encima sin pronar.", "Haz que la bola gire hacia delante."] },
    },
  },
  'drive-derecha': {
    primary: {
      en: { summary: "From a sideways position, drop the ball in front of the body and finish with the left hand on the racket's throat.", focus: ["Drop the ball in front of the body.", "Finish with the left hand on the racket's throat."] },
      es: { summary: "Desde posición lateral, soltar la bola delante del cuerpo y terminar con la mano izquierda en el corazón de la pala.", focus: ["Suelta la bola delante del cuerpo.", "Termina con la mano izquierda en el corazón de la pala."] },
    },
    secondary: {
      en: { summary: "Forehand hit from a sideways position.", focus: ["Stay in a sideways position.", "Hit the forehand from that position."] },
      es: { summary: "Golpe de derecha ejecutado de lado.", focus: ["Mantente en posición lateral.", "Golpea de derecha desde esa posición."] },
    },
    tertiary: {
      en: { summary: "Full forehand from a semi-open stance.", focus: ["Use a semi-open stance.", "Complete the full forehand."] },
      es: { summary: "Golpe de derecha completo desde una posición semiabierta.", focus: ["Usa una posición semiabierta.", "Completa el golpe de derecha."] },
    },
    final: {
      en: { summary: "From the left side: prepare sideways, hit in front while shifting weight forward and finish with the left hand on the racket's throat.", focus: ["Hit in front while shifting weight forward.", "Finish with the left hand on the racket's throat."] },
      es: { summary: "Desde el lado izquierdo: preparar de lado, impactar delante trasladando el peso hacia delante y terminar con la mano izquierda en el corazón de la pala.", focus: ["Impacta delante trasladando el peso hacia delante.", "Termina con la mano izquierda en el corazón de la pala."] },
    },
  },
  'drive-reves': {
    primary: {
      en: { summary: "Baseline backhand looking for the impact point between the knee and the hip.", focus: ["Look for the impact point.", "Hit between the knee and the hip."] },
      es: { summary: "Revés de fondo buscando el punto de impacto entre la rodilla y la cadera.", focus: ["Busca el punto de impacto.", "Impacta entre la rodilla y la cadera."] },
    },
    secondary: {
      en: { summary: "Forced backhand: reach the ball under pressure and shift weight to the left leg without crossing the right.", focus: ["Reach the ball under pressure.", "Shift weight to the left leg without crossing the right."] },
      es: { summary: "Revés forzado: llegar más exigido a la bola y pasar el peso a la pierna izquierda sin cruzar la derecha.", focus: ["Llega exigido a la bola.", "Pasa el peso a la pierna izquierda sin cruzar la derecha."] },
    },
    tertiary: {
      en: { summary: "Full baseline backhand sequence: cross-court, down the line and with lateral movement.", focus: ["Play cross-court and down the line.", "Keep control while moving laterally."] },
      es: { summary: "Revés de fondo completo en secuencia: cruzado, paralelo y con desplazamiento lateral.", focus: ["Juega cruzado y paralelo.", "Mantén el control en el desplazamiento lateral."] },
    },
    final: {
      en: { summary: "From the left side: prepare sideways, hit between the knee and the hip and shift weight forward.", focus: ["Hit between the knee and the hip.", "Shift your weight forward."] },
      es: { summary: "Desde el lado izquierdo: preparar de lado, impactar entre la rodilla y la cadera y trasladar el peso hacia delante.", focus: ["Impacta entre la rodilla y la cadera.", "Traslada el peso hacia delante."] },
    },
  },
  'volea-derecha': {
    primary: {
      en: { summary: "Demonstration of the forehand volley motion without a racket.", focus: ["Practise without a racket.", "Learn the forehand volley motion."] },
      es: { summary: "Demostración sin pala del gesto de la volea de derecha.", focus: ["Practica sin pala.", "Aprende el gesto de la volea de derecha."] },
    },
    secondary: {
      en: { summary: "Firm block of the ball in front of the body.", focus: ["Block the ball firmly.", "Meet it in front of the body."] },
      es: { summary: "Bloqueo firme de la bola por delante del cuerpo.", focus: ["Bloquea la bola con firmeza.", "Encuéntrala por delante del cuerpo."] },
    },
    tertiary: {
      en: { summary: "Impact in front, rotating the hips and shifting weight forward; the racket tip follows the ball and recovers with both hands.", focus: ["Rotate the hips and shift weight forward.", "Recover with both hands."] },
      es: { summary: "Impacto delante rotando la cadera y pasando el peso hacia delante; la punta de la pala sigue la bola y se recupera con las dos manos.", focus: ["Rota la cadera y pasa el peso hacia delante.", "Recupera con las dos manos."] },
    },
  },
  'volea-reves': {
    primary: {
      en: { summary: "Hands together, rotate the hips without moving the legs to transfer weight to the leg.", focus: ["Keep your hands together.", "Rotate the hips without moving the legs."] },
      es: { summary: "Con las manos juntas, rotar la cadera sin mover las piernas para trasladar el peso a la pierna.", focus: ["Mantén las manos juntas.", "Rota la cadera sin mover las piernas."] },
    },
    secondary: {
      en: { summary: "With a racket and a fed ball, sideways and without moving the legs, slice the ball in front of the body by rotating the hips.", focus: ["Stay sideways without moving the legs.", "Slice the ball in front of the body."] },
      es: { summary: "Con pala y bola lanzada, de lado y sin mover las piernas, cortar la bola por delante del cuerpo rotando la cadera.", focus: ["Mantente de lado sin mover las piernas.", "Corta la bola por delante del cuerpo."] },
    },
    final: {
      en: { summary: "At the net, step into the ball, slice the volley in front of the body and return to the ready position.", focus: ["Step into the ball.", "Return to the ready position."] },
      es: { summary: "En la red, dar un paso hacia la bola, volear cortado por delante del cuerpo y volver a la posición de espera.", focus: ["Da un paso hacia la bola.", "Vuelve a la posición de espera."] },
    },
  },
  'saques': {
    primary: {
      en: { summary: "Sideways to the net, drop the ball in front, let it bounce and rehearse the low-to-high motion.", focus: ["Stand sideways to the net.", "Rehearse the low-to-high motion."] },
      es: { summary: "De lado a la red, soltar la bola delante, dejarla botar y ensayar el gesto de abajo hacia arriba.", focus: ["Colócate de lado a la red.", "Ensaya el gesto de abajo hacia arriba."] },
    },
    secondary: {
      en: { summary: "With a racket, bounce the ball and hit it at or below waist height, without aiming yet.", focus: ["Bounce the ball.", "Hit at or below waist height."] },
      es: { summary: "Con pala, botar la bola y golpearla a la altura de la cintura o por debajo, sin buscar todavía dirección.", focus: ["Bota la bola.", "Golpea a la altura de la cintura o por debajo."] },
    },
    final: {
      en: { summary: "Full serve from the right side: bounce, impact in front at or below the waist and aim at the service box.", focus: ["Impact in front at or below the waist.", "Aim at the service box."] },
      es: { summary: "Saque completo desde el lado derecho: bote, impacto por delante a la cintura o por debajo y dirección al cuadro de saque.", focus: ["Impacta por delante a la cintura o por debajo.", "Dirige la bola al cuadro de saque."] },
    },
  },
  'bote-pronto': {
    primary: {
      en: { summary: "With a ball fed at the feet, legs bent and racket low in front, block the ball just after the bounce.", focus: ["Bend the legs and keep the racket low.", "Block the ball just after the bounce."] },
      es: { summary: "Con bola lanzada a los pies, piernas flexionadas y pala baja delante, bloquear la bola justo después del bote.", focus: ["Flexiona las piernas y lleva la pala baja.", "Bloquea la bola justo después del bote."] },
    },
    secondary: {
      en: { summary: "Half volley with a fed ball from a fixed position, racket low and blocking just after the bounce.", focus: ["Keep the racket low.", "Block just after the bounce."] },
      es: { summary: "Bote pronto con bola lanzada desde posición fija, pala baja y bloqueo justo después del bote.", focus: ["Mantén la pala baja.", "Bloquea justo después del bote."] },
    },
    final: {
      en: { summary: "Half volley in play with a firm racket and a short motion, no swing, then recover position.", focus: ["Use a firm racket and a short motion.", "Recover your position."] },
      es: { summary: "Bote pronto en juego con la pala firme y un gesto corto, sin swing, recuperando después la posición.", focus: ["Usa la pala firme y un gesto corto.", "Recupera la posición."] },
    },
  },
  'globo-derecha': {
    primary: {
      en: { summary: "From the left side with a fed ball, swing the open racket face under the ball and finish high.", focus: ["Open the racket face under the ball.", "Finish high."] },
      es: { summary: "Desde el lado izquierdo y con bola lanzada, pasar la pala abierta por debajo de la bola y terminar alto.", focus: ["Pasa la pala abierta por debajo de la bola.", "Termina alto."] },
    },
    final: {
      en: { summary: "Full forehand lob from the left side, looking for height and depth over the opponents.", focus: ["Look for height and depth.", "Send the ball over the opponents."] },
      es: { summary: "Globo de derecha completo desde el lado izquierdo, buscando altura y profundidad por encima de los rivales.", focus: ["Busca altura y profundidad.", "Pasa la bola por encima de los rivales."] },
    },
  },
  'globo-reves': {
    primary: {
      en: { summary: "From the left side, without waiting for the wall, swing the open racket face under the ball and finish high.", focus: ["Open the racket face under the ball.", "Finish high."] },
      es: { summary: "Desde el lado izquierdo y sin esperar la pared, pasar la pala abierta por debajo de la bola y terminar alto.", focus: ["Pasa la pala abierta por debajo de la bola.", "Termina alto."] },
    },
    final: {
      en: { summary: "Full backhand lob from the left side, looking for height and depth.", focus: ["Complete the full backhand lob.", "Look for height and depth."] },
      es: { summary: "Globo de revés completo desde el lado izquierdo, buscando altura y profundidad.", focus: ["Completa el globo de revés.", "Busca altura y profundidad."] },
    },
  },
  'globo-pared-derecha': {
    primary: {
      en: { summary: "From the left side, wait sideways for the back-glass bounce, let the ball drop and lift it with an open racket face.", focus: ["Wait sideways for the back-glass bounce.", "Let the ball drop and lift it."] },
      es: { summary: "Desde el lado izquierdo, esperar de lado el rebote en el cristal de fondo, dejar bajar la bola y levantarla con la pala abierta.", focus: ["Espera de lado el rebote en el cristal de fondo.", "Deja bajar la bola y levántala."] },
    },
  },
  'globo-pared-reves': {
    primary: {
      en: { summary: "From the right side, wait sideways for the back-glass bounce, let the ball drop and lift it with an open racket face.", focus: ["Wait sideways for the back-glass bounce.", "Let the ball drop and lift it."] },
      es: { summary: "Desde el lado derecho, esperar de lado el rebote en el cristal de fondo, dejar bajar la bola y levantarla con la pala abierta.", focus: ["Espera de lado el rebote en el cristal de fondo.", "Deja bajar la bola y levántala."] },
    },
  },
  'lateral-fondo-derecha': {
    primary: {
      en: { summary: "On the right side, turn with the ball after the side and back wall bounce, let it drop and hit in front.", focus: ["Turn with the ball after the wall bounce.", "Let it drop and hit in front."] },
      es: { summary: "Por el lado derecho, girar con la bola tras el rebote en la pared lateral y la de fondo, dejarla bajar y golpear delante.", focus: ["Gira con la bola tras el rebote en la pared.", "Déjala bajar y golpea delante."] },
    },
    final: {
      en: { summary: "Forehand off the wall in play, following the ball from the glass to the impact.", focus: ["Follow the ball from the glass.", "Stay with it until impact."] },
      es: { summary: "Salida de pared de derecha en juego, acompañando la bola desde el cristal hasta el impacto.", focus: ["Acompaña la bola desde el cristal.", "Sigue con ella hasta el impacto."] },
    },
  },
  'doble-pared-reves': {
    primary: {
      en: { summary: "On the left side, read both bounces (back and side wall) while turning with the ball, without hitting yet.", focus: ["Read both bounces.", "Turn with the ball."] },
      es: { summary: "En el lado izquierdo, leer los dos rebotes (fondo y lateral) girando con la bola, sin golpear todavía.", focus: ["Lee los dos rebotes.", "Gira con la bola."] },
    },
    final: {
      en: { summary: "Full double-wall backhand turn: get in position after the second bounce and hit in front.", focus: ["Get in position after the second bounce.", "Hit in front."] },
      es: { summary: "Giro completo de doble pared de revés: colocarse tras el segundo rebote y golpear delante.", focus: ["Colócate tras el segundo rebote.", "Golpea delante."] },
    },
  },
}
