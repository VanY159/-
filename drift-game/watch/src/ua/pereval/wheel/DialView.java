package ua.pereval.wheel;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.view.View;

/** Кермо, що крутиться разом із рукою, код і стан зв'язку. Підходить круглим і квадратним екранам. */
final class DialView extends View {
    private static final int CREAM = 0xfff6efe2, YELLOW = 0xffffc531, RED = 0xffff5a3c, DIM = 0xff4a3a52;

    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF oval = new RectF();
    private float angle;
    String code = "";
    String status = "";
    boolean good, bad;

    DialView(Context context) {
        super(context);
        setBackgroundColor(0xff1a1220);
    }

    void turn(float degrees) {
        angle = degrees;
        invalidate();
    }

    @Override protected void onDraw(Canvas canvas) {
        float cx = getWidth() / 2f, cy = getHeight() / 2f, r = Math.min(cx, cy), w = r * 0.10f;
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(w);
        paint.setColor(DIM);
        oval.set(cx - r + w, cy - r + w, cx + r - w, cy + r - w);
        canvas.drawOval(oval, paint);
        paint.setColor(good ? YELLOW : bad ? RED : CREAM);
        canvas.drawArc(oval, -90 - 14 + angle, 28, false, paint);
        paint.setStyle(Paint.Style.FILL);
        paint.setTextAlign(Paint.Align.CENTER);
        paint.setTypeface(Typeface.DEFAULT_BOLD);
        paint.setColor(CREAM);
        text(canvas, code, cx, cy - r * 0.10f, r * 0.42f, r * 1.4f);
        paint.setColor(good ? YELLOW : bad ? RED : CREAM);
        String[] lines = status.split("\n");
        for (int i = 0; i < lines.length; i++) text(canvas, lines[i], cx, cy + r * (0.20f + 0.20f * i), r * 0.155f, r * (1.5f - 0.2f * i));
    }

    private void text(Canvas canvas, String s, float x, float y, float size, float maxWidth) {
        paint.setTextSize(size);
        float width = paint.measureText(s);
        if (width > maxWidth) paint.setTextSize(size * maxWidth / width);
        canvas.drawText(s, x, y, paint);
    }
}
