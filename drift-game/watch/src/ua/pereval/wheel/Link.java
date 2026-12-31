package ua.pereval.wheel;

import java.io.IOException;

/** Тримає зв'язок із сервером і шле найсвіжіший стан датчика. Застарілі заміри не накопичуються. */
final class Link {
    interface Listener {
        void onState(boolean online, boolean game, String error);
        void onBuzz(int millis);
    }

    private static final long MIN_GAP = 25;
    private static final long PING_EVERY = 8000;

    private final String host;
    private final int port;
    private final boolean tls;
    private final String path;
    private final Listener listener;
    private final Object lock = new Object();
    private volatile boolean running;
    private WsClient client;
    private String sample;
    private boolean centre;

    Link(String host, int port, boolean tls, String code, Listener listener) {
        this.host = host;
        this.port = port;
        this.tls = tls;
        this.path = "/ws?role=watch&code=" + code;
        this.listener = listener;
    }

    void start() {
        running = true;
        new Thread(new Runnable() {
            @Override public void run() { connectLoop(); }
        }, "link").start();
    }

    void stop() {
        running = false;
        final WsClient c;
        synchronized (lock) {
            c = client;
            lock.notifyAll();
        }
        // закриття TLS теж пише в мережу, а Android забороняє це в головному потоці
        if (c != null) new Thread(new Runnable() {
            @Override public void run() { c.close(); }
        }, "link-close").start();
    }

    /** Напрям сили тяжіння в осях годинника (м/с²) і час заміру (мс). */
    void sample(float x, float y, float z, long millis) {
        double n = Math.sqrt(x * x + y * y + z * z);
        if (n < 0.5) return;
        String s = "g," + Math.round(x / n * 1000) + "," + Math.round(y / n * 1000) + "," + Math.round(z / n * 1000) + "," + millis;
        synchronized (lock) {
            sample = s;
            lock.notifyAll();
        }
    }

    void centre() {
        synchronized (lock) {
            centre = true;
            lock.notifyAll();
        }
    }

    private void connectLoop() {
        long pause = 500;
        while (running) {
            WsClient c = null;
            String error = null;
            try {
                c = new WsClient(host, port, tls, path);
                synchronized (lock) { client = c; }
                if (!running) break;
                pause = 500;
                listener.onState(true, false, null);
                final WsClient mine = c;
                Thread writer = new Thread(new Runnable() {
                    @Override public void run() { writeLoop(mine); }
                }, "link-write");
                writer.start();
                while (running) handle(c.read());
            } catch (IOException | RuntimeException e) {
                error = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
            } finally {
                synchronized (lock) {
                    client = null;
                    lock.notifyAll();
                }
                if (c != null) c.close();
            }
            if (!running) break;
            listener.onState(false, false, error);
            try { Thread.sleep(pause); } catch (InterruptedException e) { return; }
            pause = Math.min(pause * 2, 5000);
        }
    }

    private void handle(String m) {
        if (m.equals("peer:1")) listener.onState(true, true, null);
        else if (m.equals("peer:0")) listener.onState(true, false, null);
        else if (m.startsWith("buzz:")) {
            try {
                int ms = Integer.parseInt(m.substring(5));
                if (ms > 0) listener.onBuzz(Math.min(ms, 400));
            } catch (NumberFormatException ignored) { }
        }
    }

    private void writeLoop(WsClient mine) {
        long lastPing = System.currentTimeMillis();
        try {
            while (true) {
                String s;
                boolean c;
                synchronized (lock) {
                    if (client == mine && sample == null && !centre) lock.wait(1000);
                    if (client != mine || !running) return;
                    s = sample;
                    c = centre;
                    sample = null;
                    centre = false;
                }
                if (s != null) mine.send(s);
                if (c) mine.send("c");
                long now = System.currentTimeMillis();
                if (Math.abs(now - lastPing) > PING_EVERY) {
                    lastPing = now;
                    mine.send("ping");
                }
                Thread.sleep(MIN_GAP);
            }
        } catch (IOException | InterruptedException e) {
            mine.close(); // читач прокинеться з помилкою і під'єднається знову
        }
    }
}
