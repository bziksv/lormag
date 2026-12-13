<?php
/**
 * Капча гостевого оформления заказа и формы входа.
 */

function s4FormCaptchaIsGuest(): bool
{
	global $USER;
	return !(is_object($USER) && $USER->IsAuthorized());
}

function s4FormCaptchaPostedValid(): bool
{
	global $APPLICATION;
	$word = trim((string)($_POST['captcha_word'] ?? $_REQUEST['captcha_word'] ?? ''));
	$sid = trim((string)($_POST['captcha_sid'] ?? $_REQUEST['captcha_sid'] ?? ''));
	return $word !== '' && $sid !== '' && $APPLICATION->CaptchaCheckCode($word, $sid);
}

function s4FormCaptchaJsonError(string $message, string $newSid = ''): void
{
	header('Content-Type: application/json; charset=UTF-8');
	$payload = [
		'order' => [
			'ERROR' => [
				'MAIN' => [$message],
			],
		],
	];
	if ($newSid !== '') {
		$payload['order']['OFTAL_CAPTCHA'] = [
			'REQUIRED' => 'Y',
			'SID' => $newSid,
		];
	}
	echo json_encode($payload, JSON_UNESCAPED_UNICODE);
	die();
}

function s4OrderCaptchaGuard(): void
{
	$action = (string)($_POST['soa-action'] ?? $_REQUEST['soa-action'] ?? '');
	if ($action !== 'saveOrderAjax' && ($_POST['confirmorder'] ?? '') !== 'Y') {
		return;
	}
	if (!s4FormCaptchaIsGuest()) {
		return;
	}
	if (s4FormCaptchaPostedValid()) {
		return;
	}

	global $APPLICATION;
	s4FormCaptchaJsonError('Неверный код с картинки', $APPLICATION->CaptchaGetCode());
}

function s4LoginCaptchaGuard(): void
{
	if (defined('ADMIN_SECTION') && ADMIN_SECTION === true) {
		return;
	}
	if (($_POST['AUTH_FORM'] ?? '') === '' || ($_POST['TYPE'] ?? '') !== 'AUTH') {
		return;
	}
	if (s4FormCaptchaPostedValid()) {
		return;
	}

	global $APPLICATION;
	$APPLICATION->ThrowException('Неверный код с картинки');
	$APPLICATION->SetAuthResult([
		'MESSAGE' => 'Неверный код с картинки',
		'TYPE' => 'ERROR',
	]);
	unset($_POST['AUTH_FORM'], $_REQUEST['AUTH_FORM']);
}

function s4OrderCaptchaJsData(&$arResult, &$arParams): void
{
	global $APPLICATION;
	if (!isset($arResult['JS_DATA']) || !is_array($arResult['JS_DATA'])) {
		return;
	}
	if (!s4FormCaptchaIsGuest()) {
		$arResult['JS_DATA']['OFTAL_CAPTCHA'] = ['REQUIRED' => 'N', 'SID' => ''];
		return;
	}
	$arResult['JS_DATA']['OFTAL_CAPTCHA'] = [
		'REQUIRED' => 'Y',
		'SID' => $APPLICATION->CaptchaGetCode(),
	];
}
