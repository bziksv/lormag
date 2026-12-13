<?

// Readable digit-only CAPTCHA (drawing size/spacing also forced in bitrix/tools/captcha.php).
if (
	COption::GetOptionString('main', 'CAPTCHA_letters', '') !== '23456789'
	|| (int)COption::GetOptionString('main', 'CAPTCHA_textDistance_1', '0') !== 32
	|| (int)COption::GetOptionString('main', 'CAPTCHA_textDistance_2', '0') !== 32
	|| (int)COption::GetOptionString('main', 'CAPTCHA_textFontSize', '0') !== 22
) {
	COption::SetOptionString('main', 'CAPTCHA_letters', '23456789');
	COption::SetOptionString('main', 'CAPTCHA_bWaveTransformation', 'N');
	COption::SetOptionString('main', 'CAPTCHA_bLinesOverText', 'N');
	COption::SetOptionString('main', 'CAPTCHA_numEllipses', '0');
	COption::SetOptionString('main', 'CAPTCHA_numLines', '0');
	COption::SetOptionString('main', 'CAPTCHA_textAngel_1', '0');
	COption::SetOptionString('main', 'CAPTCHA_textAngel_2', '0');
	COption::SetOptionString('main', 'CAPTCHA_textDistance_1', '32');
	COption::SetOptionString('main', 'CAPTCHA_textDistance_2', '32');
	COption::SetOptionString('main', 'CAPTCHA_textFontSize', '22');
	COption::SetOptionString('main', 'CAPTCHA_textStartX', '16');
	COption::SetOptionString('main', 'CAPTCHA_arTTFFiles', 'opensans-bold.ttf');
	COption::SetOptionString('main', 'CAPTCHA_transparentTextPercent', '0');
	COption::SetOptionString('main', 'CAPTCHA_presets', '0');
}

// Капча на восстановлении/смене пароля и регистрации.
if (COption::GetOptionString('main', 'captcha_restoring_password', 'N') !== 'Y') {
	COption::SetOptionString('main', 'captcha_restoring_password', 'Y');
}
if (COption::GetOptionString('main', 'captcha_registration', 'N') !== 'Y') {
	COption::SetOptionString('main', 'captcha_registration', 'Y');
}

// SypexGeo ходит в api.sypexgeo.net (таймаут до 5с) и сильно тормозит /personal/order/make/.
if (COption::GetOptionString('main', 's4_disable_sypexgeo', 'N') !== 'Y') {
	global $DB;
	if (is_object($DB)) {
		$DB->Query("UPDATE b_geoip_handlers SET ACTIVE='N' WHERE CLASS_NAME LIKE '%SypexGeo%'");
		$DB->Query("UPDATE b_geoip_handlers SET ACTIVE='Y' WHERE CLASS_NAME LIKE '%Extension%' OR CLASS_NAME LIKE '%GeoIP2%'");
		COption::SetOptionString('main', 's4_disable_sypexgeo', 'Y');
	}
}

if (file_exists($_SERVER['DOCUMENT_ROOT'] . '/local/php_interface/include/s4_form_captcha.php')) {
	require_once $_SERVER['DOCUMENT_ROOT'] . '/local/php_interface/include/s4_form_captcha.php';
	s4OrderCaptchaGuard();
	s4LoginCaptchaGuard();
	AddEventHandler('sale', 'OnSaleComponentOrderJsData', 's4OrderCaptchaJsData');
}

AddEventHandler('main', 'OnEndBufferContent', 'lormag_sanitize_empty_display');
function lormag_sanitize_empty_display(&$content)
{
	if (!is_string($content) || $content === '' || stripos($content, 'display:') === false) {
		return;
	}
	// Yandex: CSS "display": Parse Error — empty value left by BX.style(..., '')
	$content = preg_replace('/\bstyle\s*=\s*"display\s*:\s*;\s*"/i', '', $content);
	$content = preg_replace('/\bstyle\s*=\s*\'display\s*:\s*;\s*\'/i', '', $content);
	$content = preg_replace('/(?<=[;"\'])\s*display\s*:\s*;\s*/i', '', $content);
}

AddEventHandler("iblock", "OnAfterIBlockElementAdd", Array("OnAfterIBlockElementAddClass", "OnAfterIBlockElementAddHandler"));
class OnAfterIBlockElementAddClass
{
    public static function OnAfterIBlockElementAddHandler(&$arFields)
    {
		if($arFields['RESULT']){
				$properties = [];
				$res = CIBlockElement::GetProperty($arFields['IBLOCK_ID'], $arFields["ID"], "sort", "asc", ["CODE" => "CML2_ATTRIBUTES"]);
				while ($ob = $res->GetNext())
				{
					$name = trim(strip_tags($ob['DESCRIPTION']));
					$value = trim(strip_tags($ob['VALUE']));
					$alias = Cutil::translit($name, "ru", ["max_len" => 40]);
					
					$arFieldsProperty = [
					  "NAME" => $name,
					  "CODE" => $alias,
					  "IBLOCK_ID" => $arFields['IBLOCK_ID'],
					];
					
					if (CIBlockProperty::GetList([], ["IBLOCK_ID" => $arFields['IBLOCK_ID'], "CODE" => $alias])->SelectedRowsCount() <= 0)
						(new CIBlockProperty)->Add($arFieldsProperty);
					
					$properties[$arFieldsProperty["CODE"]] = $value;
				}
				
			CIBlockElement::SetPropertyValuesEx($arFields['ID'], false, $properties);
		}
    }
}

function getCurrSection()
{
	global $APPLICATION;
	
	$dir = $APPLICATION->GetCurDir();
	
	if (str_starts_with($dir, '/catalog/')) 
	{
		$path = explode('/', substr($dir, 1, -1));
		
		if(isset($path[1]))
		{
			$code = $path[1];
			
			$db_list = CIBlockSection::GetList([], ['IBLOCK_ID' => 26, 'CODE' => $code], false, ['IBLOCK_ID', 'ID', 'CODE', 'NAME', 'UF_*']);
			if($ar_result = $db_list->GetNext())
			{
				$ar_result["URL"] = 'catalog';
				return $ar_result;
			}
		}
	}

	if (str_starts_with($dir, '/product/')) 
	{
		$path = explode('/', substr($dir, 1, -1));
		
		if(isset($path[1]))
		{
			$code = $path[1];

				
			$db_list = CIBlockSection::GetList([], ['IBLOCK_ID' => 26, '!UF_HIDE_MENU_INDEX' =>  false], false, ['IBLOCK_ID', 'ID', 'CODE', 'NAME', 'UF_*']);
			if($ar_result = $db_list->GetNext())
			{
				$aRRresult = $ar_result;
			}

			$aRRresult["URL"] = 'product';
			return $aRRresult;


			// $arSelect = Array("ID", "NAME", "IBLOCK_SECTION_ID");
			// $arFilter = ['IBLOCK_ID' => 26, 'CODE' => $code];
			// $res = CIBlockElement::GetList(Array(), $arFilter, false, Array("nPageSize"=>1), $arSelect);
			// if($ob = $res->GetNextElement())
			// {
			// 	$arFields = $ob->GetFields();
			// 	if($arFields["IBLOCK_SECTION_ID"]){
			// 		$db_list = CIBlockSection::GetList([], ['IBLOCK_ID' => 26, 'ID' => $arFields["IBLOCK_SECTION_ID"]], false, ['IBLOCK_ID', 'ID', 'CODE', 'NAME', 'UF_*']);
			// 		if($ar_result = $db_list->GetNext())
			// 		{
			// 			$ar_result["URL"] = 'product';
			// 			return $ar_result;
			// 		}
			// 	}
			// }

		}
	}

	return null;
}

function isWrapAttr($current, $target)
{
    if($current < $target)
        return true;
        
    return false;
}

if(file_exists($_SERVER['DOCUMENT_ROOT'].'/bitrix/php_interface/include/fix_name.php')){
   require_once($_SERVER['DOCUMENT_ROOT'].'/bitrix/php_interface/include/fix_name.php');
}