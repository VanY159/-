package ua.pereval.wheel;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.security.SecureRandom;
import java.util.Arrays;

import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;

/** Мінімальний клієнт WebSocket без бібліотек: короткі текстові повідомлення, ping/pong. */
final class WsClient {
    private static final int MAX_FRAME = 4096;

    private final Socket socket;
    private final DataInputStream in;
    private final OutputStream out;
    private final SecureRandom random = new SecureRandom();

    WsClient(String host, int port, boolean tls, String path) throws IOException {
        Socket plain = new Socket();
        Socket ready = plain;
        try {
            plain.connect(new InetSocketAddress(host, port), 10000);
            plain.setTcpNoDelay(true);
            plain.setSoTimeout(25000);
            if (tls) {
                SSLSocket ssl = (SSLSocket) ((SSLSocketFactory) SSLSocketFactory.getDefault()).createSocket(plain, host, port, true);
                ready = ssl;
                // на старих Android TLS 1.2 є, але вимкнений
                if (Arrays.asList(ssl.getSupportedProtocols()).contains("TLSv1.2")
                        && !Arrays.asList(ssl.getEnabledProtocols()).contains("TLSv1.2")) {
                    ssl.setEnabledProtocols(new String[] {"TLSv1.2"});
                }
                ssl.startHandshake();
                if (!HttpsURLConnection.getDefaultHostnameVerifier().verify(host, ssl.getSession())) {
                    throw new IOException("Сертифікат не для " + host);
                }
            }
            in = new DataInputStream(new BufferedInputStream(ready.getInputStream()));
            out = new BufferedOutputStream(ready.getOutputStream());
            byte[] key = new byte[16];
            random.nextBytes(key);
            out.write(("GET " + path + " HTTP/1.1\r\nHost: " + host + (tls ? "" : ":" + port)
                    + "\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: "
                    + base64(key) + "\r\nUser-Agent: wheel-watch\r\n\r\n").getBytes("US-ASCII"));
            out.flush();
            String status = readLine();
            if (!status.contains(" 101")) throw new IOException("Сервер відповів: " + status);
            while (!readLine().isEmpty()) { /* решта заголовків не потрібна */ }
        } catch (IOException | RuntimeException e) {
            try { ready.close(); } catch (IOException ignored) { }
            throw e;
        }
        socket = ready;
    }

    private String readLine() throws IOException {
        StringBuilder line = new StringBuilder();
        for (int c = in.readUnsignedByte(); c != '\n'; c = in.readUnsignedByte()) {
            if (c != '\r') line.append((char) c);
            if (line.length() > MAX_FRAME) throw new IOException("Задовгий заголовок");
        }
        return line.toString();
    }

    void send(String text) throws IOException {
        frame(0x1, text.getBytes("UTF-8"));
    }

    private synchronized void frame(int opcode, byte[] data) throws IOException {
        if (data.length > 125) throw new IOException("Задовге повідомлення");
        byte[] mask = new byte[4];
        random.nextBytes(mask);
        byte[] packet = new byte[6 + data.length];
        packet[0] = (byte) (0x80 | opcode);
        packet[1] = (byte) (0x80 | data.length);
        System.arraycopy(mask, 0, packet, 2, 4);
        for (int i = 0; i < data.length; i++) packet[6 + i] = (byte) (data[i] ^ mask[i & 3]);
        out.write(packet);
        out.flush();
    }

    /** Чекає наступне текстове повідомлення; кидає IOException, коли зв'язок скінчився. */
    String read() throws IOException {
        while (true) {
            int opcode = in.readUnsignedByte() & 0x0f;
            int length = in.readUnsignedByte() & 0x7f;
            if (length == 126) length = in.readUnsignedShort();
            else if (length == 127) throw new IOException("Завеликий кадр");
            if (length > MAX_FRAME) throw new IOException("Завеликий кадр");
            byte[] data = new byte[length];
            in.readFully(data);
            if (opcode == 0x1) return new String(data, "UTF-8");
            if (opcode == 0x9) frame(0xA, data);
            if (opcode == 0x8) throw new IOException("Сервер закрив зв'язок");
        }
    }

    void close() {
        try { socket.close(); } catch (IOException ignored) { }
    }

    /** android.util.Base64 немає на ПК, а java.util.Base64 на старих Android, тому свій. */
    static String base64(byte[] data) {
        String abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        StringBuilder s = new StringBuilder();
        for (int i = 0; i < data.length; i += 3) {
            int n = (data[i] & 255) << 16 | (i + 1 < data.length ? (data[i + 1] & 255) << 8 : 0) | (i + 2 < data.length ? data[i + 2] & 255 : 0);
            s.append(abc.charAt(n >> 18)).append(abc.charAt(n >> 12 & 63));
            s.append(i + 1 < data.length ? abc.charAt(n >> 6 & 63) : '=').append(i + 2 < data.length ? abc.charAt(n & 63) : '=');
        }
        return s.toString();
    }
}
