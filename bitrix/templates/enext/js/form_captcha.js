(function() {
	'use strict';

	function normalizeCaptchaInput(value) {
		return String(value || '').replace(/\D+/g, '').slice(0, 5);
	}

	function bindCaptchaInputs(root) {
		var scope = root || document;
		var inputs = scope.querySelectorAll('input[name="captcha_word"], input[name="CAPTCHA_WORD"]');
		for (var i = 0; i < inputs.length; i++) {
			(function(input) {
				if (input.getAttribute('data-s4-captcha-bound') === 'Y') {
					return;
				}
				input.setAttribute('data-s4-captcha-bound', 'Y');
				input.setAttribute('maxlength', '5');
				input.setAttribute('inputmode', 'numeric');
				input.setAttribute('autocomplete', 'off');
				if (!input.getAttribute('placeholder')) {
					input.setAttribute('placeholder', 'Код');
				}
				input.addEventListener('input', function() {
					var cleaned = normalizeCaptchaInput(input.value);
					if (input.value !== cleaned) {
						input.value = cleaned;
					}
				});
				if (input.value) {
					input.value = normalizeCaptchaInput(input.value);
				}
			})(inputs[i]);
		}
	}

	function validateFormCaptcha(formEl) {
		var form = formEl;
		if (!form) {
			return true;
		}
		var input = form.querySelector('input[name="captcha_word"], input[name="CAPTCHA_WORD"]');
		var value;
		if (!input) {
			return true;
		}
		value = normalizeCaptchaInput(input.value);
		input.value = value;
		return /^\d{5}$/.test(value);
	}

	window.s4NormalizeCaptchaInput = normalizeCaptchaInput;
	window.s4ValidateFormCaptcha = validateFormCaptcha;
	window.s4BindCaptchaInputs = bindCaptchaInputs;

	function startCaptchaBindings() {
		bindCaptchaInputs(document);
		document.addEventListener('focusin', function(e) {
			var target = e.target;
			if (!target || target.tagName !== 'INPUT') {
				return;
			}
			if (target.name === 'captcha_word' || target.name === 'CAPTCHA_WORD') {
				bindCaptchaInputs(target.form || document);
			}
		});
		if (window.MutationObserver && document.body) {
			var observer = new MutationObserver(function() {
				bindCaptchaInputs(document);
			});
			observer.observe(document.body, {childList: true, subtree: true});
		}
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', startCaptchaBindings);
	} else {
		startCaptchaBindings();
	}

	document.addEventListener('submit', function(e) {
		var form = e.target;
		if (!form || form.tagName !== 'FORM') {
			return;
		}
		if (!form.querySelector('input[name="captcha_word"], input[name="CAPTCHA_WORD"]')) {
			return;
		}
		if (validateFormCaptcha(form)) {
			return;
		}
		e.preventDefault();
		e.stopPropagation();
		var input = form.querySelector('input[name="captcha_word"], input[name="CAPTCHA_WORD"]');
		if (input && typeof input.focus === 'function') {
			input.focus();
		}
		if (window.BX && BX.UI && BX.UI.Notification) {
			BX.UI.Notification.Center.notify({
				content: 'Введите 5 цифр с картинки',
				autoHideDelay: 3000
			});
		} else if (window.alert) {
			window.alert('Введите 5 цифр с картинки');
		}
	}, true);
})();
