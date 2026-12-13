<?php
if (!defined('B_PROLOG_INCLUDED') || B_PROLOG_INCLUDED !== true) {
	die();
}

$arResult['USE_CAPTCHA'] = true;
if (empty($arResult['CAPTCHA_CODE'])) {
	global $APPLICATION;
	$arResult['CAPTCHA_CODE'] = $APPLICATION->CaptchaGetCode();
}
