<?define("STOP_STATISTICS", true);
define("NOT_CHECK_PERMISSIONS", true);

require_once($_SERVER["DOCUMENT_ROOT"]."/bitrix/modules/main/include/prolog_before.php");

global $APPLICATION;
global $USER;

$request = Bitrix\Main\Application::getInstance()->getContext()->getRequest();
if($request->isAjaxRequest() && $request->get("action") == "login" && !$USER->IsAuthorized()) {
	$userLogin = $request->get("USER_LOGIN");
	$userPassword = $request->get("USER_PASSWORD");
	$userRemember = $request->get("USER_REMEMBER") ?: "N";
	
	//CAPTCHA//
	$captchaSid = trim((string)$request->get("CAPTCHA_SID"));
	$captchaWord = trim((string)$request->get("CAPTCHA_WORD"));
	$captchaOk = false;
	if($captchaSid !== "" && $captchaWord !== "") {
		$captchaOk = CEnext::CheckCaptchaCode($captchaWord, $captchaSid);
		if($captchaOk) {
			CEnext::DeleteCaptcha($captchaSid);
		}
	}
	if(!$captchaOk) {
		$result = array(
			"status" => false,
			"message" => "Неверный код с картинки",
			"captcha_code" => $APPLICATION->CaptchaGetCode()
		);
		echo Bitrix\Main\Web\Json::encode($result);
		return;
	}
	
	$arUser = $USER->Login($userLogin, $userPassword, $userRemember);
	if(isset($arUser["TYPE"]) && $arUser["TYPE"] == "ERROR") {
		$result = array(
			"status" => false,
			"message" => !empty($arUser["MESSAGE"]) ? $arUser["MESSAGE"] : false,
			"captcha_code" => $APPLICATION->CaptchaGetCode()
		);
	} else {
		$result = array(
			"status" => true,
			"message" => false,
			"captcha_code" => false
		);
	}
		
	echo Bitrix\Main\Web\Json::encode($result);
}
