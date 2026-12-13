<?php
/**
 * Ровная цифровая CAPTCHA: одна базовавая линия, равномерный шаг, нормальный шрифт.
 */
if (!class_exists('CCaptcha', false)) {
	require_once $_SERVER['DOCUMENT_ROOT'] . '/bitrix/modules/main/classes/general/captcha.php';
}

class S4CaptchaFlat extends CCaptcha
{
	public function DrawText()
	{
		if ($this->bTransparentText) {
			$alpha = (int)floor($this->transparentTextPercent / 100 * 127);
		} else {
			$alpha = 0;
		}

		$fonts = is_array($this->arTTFFiles) ? array_values($this->arTTFFiles) : array();
		$fontName = $fonts ? (string)$fonts[0] : 'opensans-bold.ttf';
		$ttfFile = $_SERVER['DOCUMENT_ROOT'] . $this->ttfFilesPath . '/' . $fontName;
		if (!is_file($ttfFile)) {
			$ttfFile = $_SERVER['DOCUMENT_ROOT'] . '/bitrix/fonts/opensans-bold.ttf';
		}

		$utf = \Bitrix\Main\Text\Encoding::convertEncoding($this->code, LANG_CHARSET, 'utf-8');
		$y = (int)round(($this->imageHeight / 2) + ($this->textFontSize / 2) - 1);

		$bounds = imagettfbbox($this->textFontSize, 0, $ttfFile, $utf);
		$textWidth = max($bounds[0], $bounds[2], $bounds[4], $bounds[6])
			- min($bounds[0], $bounds[2], $bounds[4], $bounds[6]);
		$x = (int)max(8, (int)round(($this->imageWidth - $textWidth) / 2));

		$arTextColor = $this->GetColor($this->arTextColor);
		if ($this->bTransparentText) {
			$color = imagecolorallocatealpha(
				$this->image,
				$arTextColor[0],
				$arTextColor[1],
				$arTextColor[2],
				$alpha
			);
		} else {
			$color = imagecolorallocate(
				$this->image,
				$arTextColor[0],
				$arTextColor[1],
				$arTextColor[2]
			);
		}

		$drawn = imagettftext(
			$this->image,
			$this->textFontSize,
			0,
			$x,
			$y,
			$color,
			$ttfFile,
			$utf
		);

		if ($this->bEmptyText) {
			$this->EmptyText();
		}

		return is_array($drawn) ? $drawn[2] : ($x + $textWidth);
	}
}
