package io.github.harshal8126.silent;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Shader;
import android.view.View;

/** A soft blue glow along the four screen edges; its strength is the view's alpha (0–1). Draws nothing in the middle. */
final class GlowView extends View {
    private final Paint top = new Paint(), bottom = new Paint(), left = new Paint(), right = new Paint();
    private final float depth;

    GlowView(Context c) {
        super(c);
        depth = 56 * c.getResources().getDisplayMetrics().density;
        setAlpha(0f);
    }

    @Override protected void onSizeChanged(int w, int h, int ow, int oh) {
        int on = Color.argb(235, 110, 180, 255), off = Color.argb(0, 110, 180, 255);
        top.setShader(new LinearGradient(0, 0, 0, depth, on, off, Shader.TileMode.CLAMP));
        bottom.setShader(new LinearGradient(0, h, 0, h - depth, on, off, Shader.TileMode.CLAMP));
        left.setShader(new LinearGradient(0, 0, depth, 0, on, off, Shader.TileMode.CLAMP));
        right.setShader(new LinearGradient(w, 0, w - depth, 0, on, off, Shader.TileMode.CLAMP));
    }

    @Override protected void onDraw(Canvas c) {
        int w = getWidth(), h = getHeight();
        c.drawRect(0, 0, w, depth, top);
        c.drawRect(0, h - depth, w, h, bottom);
        c.drawRect(0, 0, depth, h, left);
        c.drawRect(w - depth, 0, w, h, right);
    }
}
