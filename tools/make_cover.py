#!/usr/bin/env python3
"""Draws the scene thumbnail and an itch.io cover image (original artwork)."""
import math
import os
import random

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.join(os.path.dirname(__file__), '..')
random.seed(4)
BOLD = '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'
SANS = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def draw(w, h):
    img = Image.new('RGB', (w, h))
    d = ImageDraw.Draw(img)
    # sunset sky
    for y in range(h):
        t = y / h
        c = lerp((70, 40, 120), (255, 150, 120), t) if t < 0.7 else lerp((255, 150, 120), (255, 200, 140), (t - 0.7) / 0.3)
        d.line([(0, y), (w, y)], fill=c)
    # floating islands
    for _ in range(4):
        x, y, s = random.uniform(0.05, 0.95) * w, random.uniform(0.08, 0.35) * h, random.uniform(0.03, 0.06) * w
        d.polygon([(x - s, y), (x + s, y), (x, y + s * 1.2)], fill=(90, 70, 130))
        d.ellipse([x - s * 1.05, y - s * 0.2, x + s * 1.05, y + s * 0.2], fill=(120, 200, 110))
    # mountains
    for i in range(6):
        x = i / 5 * w
        mh = random.uniform(0.25, 0.45) * h
        d.polygon([(x - w * 0.18, h * 0.78), (x, h * 0.78 - mh), (x + w * 0.18, h * 0.78)], fill=(110, 92, 150))
    # ground
    d.rectangle([0, int(h * 0.76), w, h], fill=(110, 190, 100))
    # corruption pool
    d.ellipse([w * 0.08, h * 0.82, w * 0.5, h * 0.95], fill=(60, 20, 80))
    # Vorax silhouette
    cx, base = w * 0.66, h * 0.8
    s = h / 560
    body = (45, 36, 64)
    d.polygon([(cx - 120 * s, base), (cx - 95 * s, base - 120 * s), (cx + 70 * s, base - 190 * s), (cx + 130 * s, base - 150 * s), (cx + 110 * s, base)], fill=body)
    d.rectangle([cx - 110 * s, base - 60 * s, cx - 80 * s, base], fill=body)
    d.rectangle([cx + 80 * s, base - 60 * s, cx + 110 * s, base], fill=body)
    d.polygon([(cx + 60 * s, base - 200 * s), (cx + 150 * s, base - 215 * s), (cx + 165 * s, base - 160 * s), (cx + 95 * s, base - 145 * s)], fill=body)
    for sx in (1, 2):
        hx = cx + (70 + sx * 30) * s
        d.polygon([(hx, base - 205 * s), (hx + 25 * s, base - 300 * s), (hx + 12 * s, base - 205 * s)], fill=(180, 120, 255))
    d.ellipse([cx + 130 * s, base - 200 * s, cx + 142 * s, base - 190 * s], fill=(255, 225, 80))
    # tail
    for k in range(10):
        r = (22 - k * 1.8) * s
        tx, ty = cx - 115 * s - k * 16 * s, base - 70 * s + math.sin(k * 0.8) * 14 * s + k * 3 * s
        d.ellipse([tx - r, ty - r, tx + r, ty + r], fill=body)
    # glowing core
    glow = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    g = ImageDraw.Draw(glow)
    gx, gy = cx + 85 * s, base - 120 * s
    for r in range(60, 0, -4):
        g.ellipse([gx - r * s, gy - r * s, gx + r * s, gy + r * s], fill=(200, 90, 255, int(200 * (1 - r / 60)) + 20))
    # Moki's gauntlet glow and Pip
    mx, my = w * 0.16, h * 0.8
    for r in range(40, 0, -4):
        g.ellipse([mx - r * s, my - 60 * s - r * s, mx + r * s, my - 60 * s + r * s], fill=(255, 140, 40, int(180 * (1 - r / 40)) + 30))
    for r in range(16, 0, -2):
        g.ellipse([mx + 40 * s - r * s, my - 120 * s - r * s, mx + 40 * s + r * s, my - 120 * s + r * s], fill=(255, 215, 80, int(220 * (1 - r / 16)) + 30))
    glow = glow.filter(ImageFilter.GaussianBlur(3))
    img.paste(glow, (0, 0), glow)
    d = ImageDraw.Draw(img)
    d.ellipse([mx - 18 * s, my - 70 * s, mx + 18 * s, my - 20 * s], fill=(242, 234, 216))
    d.ellipse([mx - 30 * s, my - 55 * s, mx - 12 * s, my - 37 * s], fill=(255, 138, 43))
    d.ellipse([mx + 12 * s, my - 55 * s, mx + 30 * s, my - 37 * s], fill=(255, 138, 43))
    # crystals
    for x in (0.08, 0.36, 0.92):
        px, py = w * x, h * 0.78
        d.polygon([(px - 10 * s, py), (px, py - 60 * s), (px + 10 * s, py)], fill=(95, 244, 255))
        d.polygon([(px + 8 * s, py), (px + 20 * s, py - 40 * s), (px + 28 * s, py)], fill=(255, 123, 213))
    # title
    size = int(h * 0.15)
    tf = ImageFont.truetype(BOLD, size)
    while d.textlength('WORLDBREAKER', font=tf) > w * 0.9:
        size -= 4
        tf = ImageFont.truetype(BOLD, size)
    sf = ImageFont.truetype(SANS, int(h * 0.05))
    title = 'WORLDBREAKER'
    tw = d.textlength(title, font=tf)
    for o in range(6, 0, -1):
        d.text(((w - tw) / 2 + o, h * 0.06 + o), title, font=tf, fill=(40, 20, 60))
    d.text(((w - tw) / 2, h * 0.06), title, font=tf, fill=(255, 210, 90))
    sub = 'Break the world. Become its weapon.'
    sw = d.textlength(sub, font=sf)
    d.text(((w - sw) / 2 + 2, h * 0.24 + 2), sub, font=sf, fill=(40, 20, 60))
    d.text(((w - sw) / 2, h * 0.24), sub, font=sf, fill=(255, 255, 255))
    return img


if __name__ == '__main__':
    draw(1024, 1024).save(os.path.join(ROOT, 'images', 'scene-thumbnail.png'))
    os.makedirs(os.path.join(ROOT, 'images'), exist_ok=True)
    draw(1260, 1000).save(os.path.join(ROOT, 'images', 'itch-cover.png'))
    print('ok')
