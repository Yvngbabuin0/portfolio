//! La barrera de energía: dos mitades que se rasgan y las chispas que sueltan.
//!
//! Cada mitad es una columna de filas. Cada fila sabe hasta dónde llega la energía, en
//! píxeles desde su lado de la pantalla. No es una tela: aguanta quieta hasta que la fuerza la
//! vence y entonces se parte de golpe, sin rebotar. Donde un dedo la toca, saltan chispas.

pub const ROWS: usize = 24;
pub const MOTES: usize = 700;
pub const SPARKS: usize = 420;
/// Cuatro dedos por lado.
pub const TOUCHES: usize = 8;
const STEP: f32 = 1.0 / 120.0;

#[derive(Clone, Copy, Default)]
struct Mote {
    x: f32,
    y: f32,
    vx: f32,
    vy: f32,
    life: f32,
    span: f32,
    size: f32,
}

/// Una chispa: sale disparada, cae y se apaga enseguida.
#[derive(Clone, Copy, Default)]
struct Spark {
    x: f32,
    y: f32,
    vx: f32,
    vy: f32,
    life: f32,
    span: f32,
}

/// Lo que pide la página en cada fotograma.
#[derive(Clone, Copy, Default)]
pub struct Pull {
    /// Hasta dónde llega la cortina si nadie la toca.
    pub rest: f32,
    /// Dónde están las manos, y con cuánta fuerza agarran (0 a 1).
    pub hand: f32,
    pub hand_y: f32,
    pub grip: f32,
    /// Cuánto polvo sale (0 a 1).
    pub dust: f32,
}

pub struct Curtain {
    width: f32,
    height: f32,
    edge: [[f32; ROWS]; 2],
    speed: [[f32; ROWS]; 2],
    /// Hasta dónde ha cedido cada fila: va a saltos detrás de la fuerza.
    given: [[f32; ROWS]; 2],
    motes: Vec<Mote>,
    sparks: Vec<Spark>,
    next: usize,
    /// Por dedo: x, y, cuánto ha atravesado y con cuánta fuerza toca. Lo escribe la página.
    touches: [f32; TOUCHES * 4],
    before: [f32; TOUCHES * 4],
    /// Bordes de las dos mitades; por mota, posición, brillo y tamaño; por chispa, posición, velocidad y brillo.
    out: Vec<f32>,
    pending: f32,
    time: f32,
    owed: f32,
    random: u32,
    placed: bool,
}

impl Curtain {
    pub fn new() -> Self {
        Self {
            width: 1.0,
            height: 1.0,
            edge: [[0.0; ROWS]; 2],
            speed: [[0.0; ROWS]; 2],
            given: [[0.0; ROWS]; 2],
            motes: vec![Mote::default(); MOTES],
            sparks: vec![Spark::default(); SPARKS],
            next: 0,
            touches: [0.0; TOUCHES * 4],
            before: [0.0; TOUCHES * 4],
            out: vec![0.0; ROWS * 2 + MOTES * 4 + SPARKS * 5 + 1],
            pending: 0.0,
            time: 0.0,
            owed: 0.0,
            random: 0x51ab_90c3,
            placed: false,
        }
    }

    fn chance(&mut self) -> f32 {
        self.random ^= self.random << 13;
        self.random ^= self.random >> 17;
        self.random ^= self.random << 5;
        (self.random >> 8) as f32 / 16_777_216.0
    }

    pub fn resize(&mut self, width: f32, height: f32) {
        self.width = width;
        self.height = height;
        self.placed = false;
    }

    pub fn advance(&mut self, seconds: f32, pull: Pull) {
        if !self.placed {
            self.edge = [[pull.rest; ROWS]; 2];
            self.given = self.edge;
            self.speed = [[0.0; ROWS]; 2];
            self.before = self.touches;
            self.placed = true;
        }
        let seconds = seconds.clamp(0.0, 0.05);
        self.strike(seconds, pull);
        self.pending += seconds;
        while self.pending >= STEP {
            self.pending -= STEP;
            self.time += STEP;
            self.hang(pull);
            self.drift(pull);
            self.fly();
        }
        self.write();
    }

    fn hang(&mut self, pull: Pull) {
        let open = ((pull.rest - pull.hand) * pull.grip).max(0.0);
        // La grieta corre hacia arriba y abajo tanto más cuanto más tiran.
        let reach = self.height * 0.1 + open * 1.35 * (self.height / self.width).max(1.0);
        for side in 0..2 {
            for row in 0..ROWS {
                let y = row as f32 / (ROWS - 1) as f32 * self.height;
                let away = (y - pull.hand_y).abs();
                let shape = (1.0 - (away / reach).powf(1.35)).max(0.0);
                let force = pull.rest - open * shape;
                // Aguanta, y de pronto cede un trozo entero.
                let hold = 10.0 + 26.0 * ((row * 37 + side * 11) % 17) as f32 / 16.0;
                let given = &mut self.given[side][row];
                let broke = (force - *given).abs() > hold;
                if broke {
                    *given = force;
                } else {
                    *given += (force - *given) * STEP * 3.0;
                }
                let old = self.edge[side][row];
                // Se parte deprisa y se cierra más despacio. Va siempre directa: nunca se pasa.
                let rate = if *given < old { 30.0 / (1.0 + away / self.height) } else { 10.0 };
                let new = old + (*given - old) * (1.0 - (-STEP * rate).exp());
                self.edge[side][row] = new;
                self.speed[side][row] = (new - old) / STEP;
                if broke && pull.dust > 0.0 && old > 0.0 {
                    for _ in 0..2 {
                        let x = if side == 0 { old } else { self.width - old };
                        let jump = (self.chance() - 0.5) * self.height / ROWS as f32;
                        let inward = if side == 0 { 1.0 } else { -1.0 };
                        self.spark(x, y + jump, inward * 260.0, -90.0, 420.0);
                    }
                }
            }
        }
    }

    /// Los dedos contra la barrera: chisporrotean al apoyarse, estallan al atravesarla y dejan
    /// un reguero al rasgarla.
    fn strike(&mut self, seconds: f32, pull: Pull) {
        if pull.dust > 0.0 && seconds > 0.0 {
            for i in 0..TOUCHES {
                let [x, y, deep, heat] = [0, 1, 2, 3].map(|k| self.touches[i * 4 + k]);
                let [x0, y0, deep0, heat0] = [0, 1, 2, 3].map(|k| self.before[i * 4 + k]);
                if heat <= 0.0 {
                    continue;
                }
                if deep > 0.0 && deep0 <= 0.0 {
                    for _ in 0..26 {
                        self.spark(x, y, 0.0, -120.0, 1150.0);
                    }
                }
                let fresh = heat0 <= 0.0;
                let (vx, vy) = if fresh { (0.0, 0.0) } else { ((x - x0) / seconds, (y - y0) / seconds) };
                let fast = vx.hypot(vy).min(1600.0);
                // Media de chispas por fotograma; la parte que sobra, a suerte.
                let mut many = heat * (34.0 + fast * 0.22) * seconds;
                while many > 0.0 {
                    if self.chance() < many {
                        let back = if fast > 1.0 { -0.55 } else { 0.0 };
                        self.spark(
                            x,
                            y,
                            vx.clamp(-900.0, 900.0) * back,
                            vy.clamp(-900.0, 900.0) * back - 110.0,
                            430.0 + fast * 0.3,
                        );
                    }
                    many -= 1.0;
                }
            }
        }
        self.before = self.touches;
    }

    fn spark(&mut self, x: f32, y: f32, vx: f32, vy: f32, force: f32) {
        let angle = self.chance() * core::f32::consts::TAU;
        let push = force * (0.2 + 0.8 * self.chance());
        let span = 0.18 + 0.75 * self.chance() * self.chance();
        self.sparks[self.next] = Spark {
            x,
            y,
            vx: vx + angle.cos() * push,
            vy: vy + angle.sin() * push,
            life: span,
            span,
        };
        self.next = (self.next + 1) % SPARKS;
    }

    fn fly(&mut self) {
        for s in self.sparks.iter_mut().filter(|s| s.life > 0.0) {
            s.life -= STEP;
            s.vy += 1100.0 * STEP;
            let drag = 1.0 - 1.7 * STEP;
            s.vx *= drag;
            s.vy *= drag;
            s.x += s.vx * STEP;
            s.y += s.vy * STEP;
        }
    }

    fn drift(&mut self, pull: Pull) {
        self.owed += pull.dust * 190.0 * STEP;
        let (width, height, time) = (self.width, self.height, self.time);
        for i in 0..MOTES {
            let mut m = self.motes[i];
            if m.life <= 0.0 {
                if self.owed < 1.0 {
                    continue;
                }
                self.owed -= 1.0;
                // Nace en el borde de una cortina.
                let side = (self.chance() > 0.5) as usize;
                let row = (self.chance() * (ROWS - 1) as f32) as usize;
                let edge = self.edge[side][row] - self.chance() * self.chance() * width * 0.3;
                m.x = if side == 0 { edge } else { width - edge };
                m.y = (row as f32 + self.chance()) / (ROWS - 1) as f32 * height;
                m.vx =
                    (self.chance() - 0.5) * 60.0 + self.speed[side][row] * if side == 0 { 0.3 } else { -0.3 };
                m.vy = -20.0 - 50.0 * self.chance();
                m.span = 1.6 + 2.8 * self.chance();
                m.life = m.span;
                m.size = 1.5 + 7.0 * self.chance().powi(4);
            } else {
                m.life -= STEP;
                let wind = (m.y * 0.011 + time * 0.9).sin() + (m.x * 0.013 - time * 0.6).cos();
                m.vx += wind * 46.0 * STEP;
                m.vy += (-14.0 - m.vy * 0.4) * STEP;
                m.vx *= 1.0 - 0.9 * STEP;
                m.x += m.vx * STEP;
                m.y += m.vy * STEP;
            }
            self.motes[i] = m;
        }
        self.owed = self.owed.min(4.0);
    }

    fn write(&mut self) {
        let mut moving = 0.0f32;
        for side in 0..2 {
            for row in 0..ROWS {
                self.out[side * ROWS + row] = self.edge[side][row];
                moving = moving.max(self.speed[side][row].abs());
            }
        }
        for (i, m) in self.motes.iter().enumerate() {
            let age = if m.span > 0.0 { m.life / m.span } else { 0.0 };
            let twinkle = 0.55 + 0.45 * (self.time * (3.0 + (i % 7) as f32) + i as f32).sin();
            let glow = (age * (1.0 - age) * 4.0).max(0.0) * twinkle;
            self.out[ROWS * 2 + i * 4..][..4].copy_from_slice(&[m.x, m.y, glow, m.size]);
            if m.life > 0.0 {
                moving = moving.max(10.0);
            }
        }
        for (i, s) in self.sparks.iter().enumerate() {
            let glow = if s.life > 0.0 { (s.life / s.span).sqrt() } else { 0.0 };
            self.out[ROWS * 2 + MOTES * 4 + i * 5..][..5].copy_from_slice(&[s.x, s.y, s.vx, s.vy, glow]);
            if s.life > 0.0 {
                moving = moving.max(10.0);
            }
        }
        *self.out.last_mut().unwrap() = moving;
    }
}

impl Default for Curtain {
    fn default() -> Self {
        Self::new()
    }
}

// Interfaz con JavaScript. `curtain` tiene que venir siempre de `curtain_new`.
#[allow(clippy::missing_safety_doc)]
mod exports {
    use super::{Curtain, Pull};

    #[unsafe(no_mangle)]
    pub extern "C" fn curtain_new() -> *mut Curtain {
        Box::into_raw(Box::new(Curtain::new()))
    }

    #[unsafe(no_mangle)]
    pub unsafe extern "C" fn curtain_out(curtain: &Curtain) -> *const f32 {
        curtain.out.as_ptr()
    }

    #[unsafe(no_mangle)]
    pub unsafe extern "C" fn curtain_touches(curtain: &mut Curtain) -> *mut f32 {
        curtain.touches.as_mut_ptr()
    }

    #[unsafe(no_mangle)]
    pub unsafe extern "C" fn curtain_resize(curtain: &mut Curtain, width: f32, height: f32) {
        curtain.resize(width, height);
    }

    #[unsafe(no_mangle)]
    pub unsafe extern "C" fn curtain_advance(
        curtain: &mut Curtain,
        seconds: f32,
        rest: f32,
        hand: f32,
        hand_y: f32,
        grip: f32,
        dust: f32,
    ) {
        curtain.advance(
            seconds,
            Pull {
                rest,
                hand,
                hand_y,
                grip,
                dust,
            },
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(curtain: &mut Curtain, seconds: f32, pull: Pull) {
        for _ in 0..(seconds * 60.0) as usize {
            curtain.advance(1.0 / 60.0, pull);
        }
    }

    fn closed() -> (Curtain, Pull) {
        let mut curtain = Curtain::new();
        curtain.resize(1400.0, 900.0);
        let pull = Pull {
            rest: 700.0,
            hand: 700.0,
            hand_y: 450.0,
            ..Pull::default()
        };
        run(&mut curtain, 0.5, pull);
        (curtain, pull)
    }

    #[test]
    fn cerrada_y_quieta_no_se_mueve() {
        let (curtain, _) = closed();
        assert!(curtain.edge.iter().flatten().all(|e| (e - 700.0).abs() < 0.1));
        assert_eq!(*curtain.out.last().unwrap(), 0.0);
    }

    #[test]
    fn la_mano_tira_mas_de_la_tela_que_tiene_cerca() {
        let (mut curtain, pull) = closed();
        run(
            &mut curtain,
            1.5,
            Pull {
                hand: 450.0,
                grip: 1.0,
                ..pull
            },
        );
        let edge = curtain.edge[0];
        assert!(edge[ROWS / 2] < 520.0, "{edge:?}");
        assert!(
            edge[0] > edge[ROWS / 2] + 60.0 && edge[ROWS - 1] > edge[ROWS / 2] + 60.0,
            "{edge:?}"
        );
    }

    #[test]
    fn se_parte_sin_rebotar_y_luego_se_para() {
        let (mut curtain, pull) = closed();
        let open = Pull { rest: 60.0, ..pull };
        let mut last = curtain.edge;
        for _ in 0..360 {
            curtain.advance(1.0 / 60.0, open);
            for (now, was) in curtain.edge.iter().flatten().zip(last.iter().flatten()) {
                assert!(*now <= was + 0.01 && *now >= 59.9, "{now} {was}");
            }
            last = curtain.edge;
        }
        assert!(curtain.edge.iter().flatten().all(|e| (e - 60.0).abs() < 0.5));
        assert!(*curtain.out.last().unwrap() < 1.0);
    }

    #[test]
    fn un_dedo_suelta_chispas_al_tocar_y_estalla_al_atravesar() {
        let (mut curtain, pull) = closed();
        let pull = Pull { dust: 1.0, ..pull };
        let lit = |c: &Curtain| c.sparks.iter().filter(|s| s.life > 0.0).count();
        curtain.advance(1.0 / 60.0, pull);
        assert_eq!(lit(&curtain), 0);
        curtain.touches[..4].copy_from_slice(&[600.0, 400.0, 0.0, 1.0]);
        run(&mut curtain, 0.3, pull);
        let pressing = lit(&curtain);
        assert!(pressing > 0 && pressing < 20, "{pressing}");
        curtain.touches[2] = 0.05;
        curtain.advance(1.0 / 60.0, pull);
        assert!(lit(&curtain) >= pressing + 15, "{}", lit(&curtain));
    }

    #[test]
    fn el_polvo_no_da_numeros_raros_y_se_acaba() {
        let (mut curtain, pull) = closed();
        run(&mut curtain, 3.0, Pull { dust: 1.0, ..pull });
        assert!(curtain.motes.iter().filter(|m| m.life > 0.0).count() > 200);
        run(&mut curtain, 6.0, pull);
        assert!(curtain.out.iter().all(|n| n.is_finite()));
        assert!(curtain.motes.iter().all(|m| m.life <= 0.0));
    }
}
