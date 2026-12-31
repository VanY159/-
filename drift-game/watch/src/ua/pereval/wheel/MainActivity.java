package ua.pereval.wheel;

import android.app.Activity;
import android.content.SharedPreferences;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Bundle;
import android.os.Vibrator;
import android.view.View;
import android.view.WindowManager;

import java.security.SecureRandom;

/** Годинник як кермо: читає нахил руки й шле його грі. Торкання екрана = «кермо зараз рівно». */
public final class MainActivity extends Activity implements SensorEventListener, Link.Listener {
    private DialView dial;
    private SensorManager sensors;
    private Sensor sensor;
    private Vibrator vibrator;
    private Link link;
    private final float[] g = new float[3];
    private boolean primed;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        sensors = (SensorManager) getSystemService(SENSOR_SERVICE);
        vibrator = (Vibrator) getSystemService(VIBRATOR_SERVICE);
        sensor = sensors.getDefaultSensor(Sensor.TYPE_GRAVITY);
        if (sensor == null) sensor = sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
        dial = new DialView(this);
        String code = code();
        dial.code = code.substring(0, 3) + " " + code.substring(3);
        dial.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                if (link != null) link.centre();
                buzz(30);
            }
        });
        setContentView(dial);
    }

    /** Код один назавжди, щоб вводити його в грі лише раз. */
    private String code() {
        SharedPreferences prefs = getSharedPreferences("wheel", MODE_PRIVATE);
        String code = prefs.getString("code", null);
        if (code == null) {
            code = String.valueOf(100000 + new SecureRandom().nextInt(900000));
            prefs.edit().putString("code", code).apply();
        }
        return code;
    }

    @Override protected void onResume() {
        super.onResume();
        primed = false;
        if (sensor == null || !sensors.registerListener(this, sensor, SensorManager.SENSOR_DELAY_GAME)) {
            show(false, true, "Немає\nакселерометра");
            return;
        }
        show(false, false, "З'єднання…");
        link = new Link(Config.HOST, 443, true, code(), this);
        link.start();
    }

    @Override protected void onPause() {
        super.onPause();
        sensors.unregisterListener(this);
        if (link != null) link.stop();
        link = null;
    }

    @Override public void onSensorChanged(SensorEvent e) {
        // звичайний акселерометр чує ще й поштовхи, тому згладжуємо його сильніше
        float k = !primed ? 1f : sensor.getType() == Sensor.TYPE_GRAVITY ? 1f : 0.25f;
        for (int i = 0; i < 3; i++) g[i] += (e.values[i] - g[i]) * k;
        primed = true;
        if (link != null) link.sample(g[0], g[1], g[2], e.timestamp / 1000000L);
        dial.turn((float) Math.toDegrees(Math.atan2(g[0], g[1])));
    }

    @Override public void onAccuracyChanged(Sensor s, int accuracy) { }

    @Override public void onState(final boolean online, final boolean game, final String error) {
        runOnUiThread(new Runnable() {
            @Override public void run() {
                if (link == null) return;
                if (game) show(true, false, "Кермо готове\nторкнись = рівно");
                else if (online) show(false, false, "Введи код\nу грі");
                else show(false, true, "Немає зв'язку\n" + (error == null ? "" : error));
            }
        });
    }

    private void show(boolean good, boolean bad, String status) {
        dial.good = good;
        dial.bad = bad;
        dial.status = status;
        dial.invalidate();
    }

    @Override public void onBuzz(int millis) { buzz(millis); }

    @SuppressWarnings("deprecation")
    private void buzz(int millis) {
        if (vibrator != null) vibrator.vibrate(millis);
    }
}
