import os
import base64
from datetime import datetime, timezone
from typing import Dict, List, Optional

try:
    from playwright.async_api import async_playwright
    PLAYWRIGHT_AVAILABLE = True
except ImportError:
    PLAYWRIGHT_AVAILABLE = False


class ScreenshotService:
    """Capture high-resolution screenshots of 3D viewer for reports."""

    @staticmethod
    def get_capabilities() -> Dict[str, any]:
        return {
            "playwright_available": PLAYWRIGHT_AVAILABLE,
            "headless_browser": PLAYWRIGHT_AVAILABLE,
            "max_resolution": "4096x4096",
        }

    @staticmethod
    async def capture_viewer_screenshot(
        project_id: int,
        viewer_url: str,
        output_path: str,
        width: int = 1920,
        height: int = 1080,
        wait_for_selector: str = "canvas",
        extra_wait_ms: int = 3000,
    ) -> Dict[str, any]:
        """
        Capture a screenshot of the 3D viewer using headless browser.
        Requires Playwright to be installed.
        """
        if not PLAYWRIGHT_AVAILABLE:
            raise RuntimeError(
                "Playwright not available. Install with: pip install playwright && playwright install chromium"
            )

        os.makedirs(os.path.dirname(output_path), exist_ok=True)

        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True)
            page = await browser.new_page(viewport={"width": width, "height": height})

            # Navigate to viewer URL
            await page.goto(viewer_url, wait_until="networkidle")

            # Wait for Three.js canvas to be ready
            await page.wait_for_selector(wait_for_selector, timeout=30000)

            # Additional wait for WebGL rendering to complete
            await page.wait_for_timeout(extra_wait_ms)

            # Capture screenshot
            await page.screenshot(path=output_path, full_page=False, type="png")

            await browser.close()

        return {
            "output_path": output_path,
            "width": width,
            "height": height,
            "format": "PNG",
            "captured_at": datetime.now(timezone.utc).isoformat(),
        }

    @staticmethod
    def capture_placeholder_screenshot(
        project_id: int,
        output_path: str,
        width: int = 800,
        height: int = 600,
    ) -> Dict[str, any]:
        """
        Generate a placeholder screenshot when Playwright is not available.
        Creates a simple image with project info.
        """
        try:
            from PIL import Image, ImageDraw, ImageFont
        except ImportError:
            # Create a minimal placeholder using basic graphics
            import struct

            os.makedirs(os.path.dirname(output_path), exist_ok=True)

            # Create a simple PPM image as fallback
            img_data = bytearray()
            img_data.extend(b"P6\n")
            img_data.extend(f"{width} {height}\n255\n".encode())
            for y in range(height):
                for x in range(width):
                    # Gradient background
                    r = int((x / width) * 50 + 15)
                    g = int((y / height) * 30 + 10)
                    b = int(((x + y) / (width + height)) * 40 + 20)
                    img_data.extend(struct.pack("BBB", r, g, b))

            with open(output_path, "wb") as f:
                f.write(img_data)

            return {
                "output_path": output_path,
                "width": width,
                "height": height,
                "format": "PPM (fallback)",
                "captured_at": datetime.now(timezone.utc).isoformat(),
                "note": "Generated placeholder - install Playwright for real 3D screenshots",
            }

        # If PIL is available, create a nice placeholder
        img = Image.new("RGB", (width, height), color=(9, 13, 22))
        draw = ImageDraw.Draw(img)

        # Draw gradient-like background
        for y in range(height):
            r = int(9 + (y / height) * 20)
            g = int(13 + (y / height) * 15)
            b = int(22 + (y / height) * 25)
            draw.line([(0, y), (width, y)], fill=(r, g, b))

        # Add text
        try:
            font = ImageFont.load_default()
        except Exception:
            font = None

        text_lines = [
            "BuildGuard AI",
            f"Project #{project_id} 3D Viewer",
            "Screenshot Placeholder",
            "Install Playwright for real WebGL captures",
            datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        ]

        y_offset = height // 2 - 60
        for line in text_lines:
            if font:
                bbox = draw.textbbox((0, 0), line, font=font)
                text_width = bbox[2] - bbox[0]
                draw.text(
                    ((width - text_width) // 2, y_offset),
                    line,
                    fill=(34, 211, 238),
                    font=font,
                )
            y_offset += 30

        os.makedirs(os.path.dirname(output_path), exist_ok=True)
        img.save(output_path, "PNG")

        return {
            "output_path": output_path,
            "width": width,
            "height": height,
            "format": "PNG",
            "captured_at": datetime.now(timezone.utc).isoformat(),
            "note": "Placeholder image - install Playwright for real 3D captures",
        }