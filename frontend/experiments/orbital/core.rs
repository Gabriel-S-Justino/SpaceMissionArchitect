//! Núcleo experimental de Lambert. SI, precisão dupla, uma revolução.
use std::f64::consts::PI;

fn stumpff(z: f64) -> (f64, f64) {
    if z.abs() <= 1e-8 {
        return (
            0.5 - z / 24. + z * z / 720.,
            1. / 6. - z / 120. + z * z / 5040.,
        );
    }
    let s = z.abs().sqrt();
    if z > 0. {
        ((1. - s.cos()) / z, (s - s.sin()) / (s * s * s))
    } else {
        ((s.cosh() - 1.) / (-z), (s.sinh() - s) / (s * s * s))
    }
}

// Retorna y para os coeficientes de Lagrange, NaN se não há raiz no intervalo.
#[no_mangle]
pub extern "C" fn lambert_y(r_sum: f64, a: f64, target: f64) -> f64 {
    if !(r_sum > 0. && target > 0. && a.is_finite() && a.abs() >= 1e-12) {
        return f64::NAN;
    }
    let eval = |z: f64| {
        let (c, s) = stumpff(z);
        let y = r_sum + a * (z * s - 1.) / c.sqrt();
        let ratio = y / c;
        (y, ratio * ratio.sqrt() * s + a * y.sqrt() - target)
    };
    let mut lo = -4. * PI * PI;
    let mut hi = 4. * PI * PI - 1e-6;
    while eval(lo).0 < 0. && lo < hi {
        lo += 0.1;
    }
    if !(eval(lo).1 < 0. && eval(hi).1 > 0.) {
        return f64::NAN;
    }
    for _ in 0..400 {
        let z = (lo + hi) / 2.;
        let (y, f) = eval(z);
        if !f.is_finite() {
            return f64::NAN;
        }
        if f < 0. {
            lo = z;
        } else {
            hi = z;
        }
        if f == 0. || hi - lo <= 4e-16 * z.abs().max(1.) {
            return y;
        }
    }
    f64::NAN
}

#[test]
fn quarter_circle() {
    // Órbita circular de raio e mu unitários, transferência de 90 graus.
    assert!((lambert_y(2., 1., PI / 2.) - 1.).abs() < 1e-12);
}
#[test]
fn invalid_geometry() {
    assert!(lambert_y(2., 0., 1.).is_nan());
    assert!(lambert_y(2., 1., -1.).is_nan());
}
#[test]
fn near_parabolic() {
    assert_eq!(stumpff(0.), (0.5, 1. / 6.));
    for z in [-1e-9, 1e-9] {
        let (c, s) = stumpff(z);
        assert!((c - 0.5).abs() < 1e-9 && (s - 1. / 6.).abs() < 1e-9);
    }
}
