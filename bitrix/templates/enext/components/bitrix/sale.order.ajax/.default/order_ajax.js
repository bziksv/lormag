BX.namespace('BX.Sale.OrderAjaxComponent');

(function() {
	'use strict';

	//Show empty default property value to multiple properties without default values
	if(BX.Sale && BX.Sale.Input && BX.Sale.Input.Utils) {
		BX.Sale.Input.Utils.asMultiple = function(value) {
			if(value === undefined || value === null || value === '') {
				return [];
			} else if(value.constructor === Array) {
				var i = 0, length = value.length, val;

				for(; i < length;) {
					val = value[i];

					if(val === undefined || val === null || val === '') {
						value.splice(i, 1);
						--length;
					} else {
						++i;
					}
				}

				return value.length ? value : [''];
			} else {
				return [value];
			}
		};
	}

	BX.Sale.OrderAjaxComponent = {
		initializePrimaryFields: function() {
			this.BXFormPosting = false;
			this.regionBlockNotEmpty = false;
			this.locationsInitialized = false;
			this.locations = {};
			this.cleanLocations = {};
			this.locationsTemplate = '';
			this.pickUpMapFocused = false;
			this.options = {};
			this.activeSectionId = '';
			this.firstLoad = true;
			this.initialized = {};
			this.mapsReady = false;
			this.lastSelectedDelivery = 0;
			this.deliveryLocationInfo = {};
			this.deliveryPagination = {};
			this.deliveryCachedInfo = [];
			this.paySystemPagination = {};
			this.validation = {};
			this.hasErrorSection = {};
			this.pickUpPagination = {};
			this.timeOut = {};
			this.isMobile = BX.browser.IsMobile();
			this.isHttps = window.location.protocol === "https:";
			this.orderSaveAllowed = false;
			this.socServiceHiddenNode = false;
			this.iti = {};
		},

		//Initialization of sale.order.ajax component js
		init: function(parameters) {
			this.initializePrimaryFields();

			this.result = parameters.result || {};
			this.prepareLocations(parameters.locations);
			this.initialCountry = parameters.initialCountry || '';
			this.params = parameters.params || {};
			this.signedParamsString = parameters.signedParamsString || '';
			this.currency = parameters.currency || '';
			this.siteId = parameters.siteId || '';
			this.defSiteId = parameters.defSiteId || '';
			this.objectId = parameters.objectId || false;
			this.ajaxUrl = parameters.ajaxUrl || '';
			this.templateFolder = parameters.templateFolder || '';
			this.defaultBasketItemLogo = this.templateFolder + "/images/product_logo.png";
			this.defaultStoreLogo = this.templateFolder + "/images/pickup_logo.png";
			this.defaultDeliveryLogo = this.templateFolder + "/images/delivery_logo.png";
			this.defaultPaySystemLogo = this.templateFolder + "/images/pay_system_logo.png";

			this.orderBlockNode = BX(parameters.orderBlockId);
			this.totalBlockNode = BX(parameters.totalBlockId);
			this.mobileTotalBlockNode = BX(parameters.totalBlockId + '-mobile');
			this.savedFilesBlockNode = BX('bx-soa-saved-files');
			this.orderSaveBlockNode = BX('bx-soa-orderSave');
			this.mainErrorsNode = BX('bx-soa-main-notifications');

			this.authBlockNode = BX(parameters.authBlockId);
			this.authHiddenBlockNode = BX(parameters.authBlockId + '-hidden');
			this.basketBlockNode = BX(parameters.basketBlockId);
			this.basketHiddenBlockNode = BX(parameters.basketBlockId + '-hidden');
			this.regionBlockNode = BX(parameters.regionBlockId);
			this.regionHiddenBlockNode = BX(parameters.regionBlockId + '-hidden');
			this.paySystemBlockNode = BX(parameters.paySystemBlockId);
			this.paySystemHiddenBlockNode = BX(parameters.paySystemBlockId + '-hidden');
			this.deliveryBlockNode = BX(parameters.deliveryBlockId);
			this.deliveryHiddenBlockNode = BX(parameters.deliveryBlockId + '-hidden');
			this.pickUpBlockNode = BX(parameters.pickUpBlockId);
			this.pickUpHiddenBlockNode = BX(parameters.pickUpBlockId + '-hidden');
			this.propsBlockNode = BX(parameters.propsBlockId);
			this.propsHiddenBlockNode = BX(parameters.propsBlockId + '-hidden');

			if(this.result.SHOW_AUTH) {
				this.authBlockNode.style.display = '';
				BX.addClass(this.authBlockNode, 'bx-active');
				this.authGenerateUser = this.result.AUTH.new_user_registration_email_confirmation !== 'Y' && this.result.AUTH.new_user_phone_required !== 'Y';
			}

			if(this.totalBlockNode) {
				this.totalInfoBlockNode = this.totalBlockNode.querySelector('.bx-soa-cart-total');
				this.totalGhostBlockNode = this.totalBlockNode.querySelector('.bx-soa-cart-total-ghost');
			}

			this.options.deliveriesPerPage = parseInt(parameters.params.DELIVERIES_PER_PAGE);
			this.options.paySystemsPerPage = parseInt(parameters.params.PAY_SYSTEMS_PER_PAGE);
			this.options.pickUpsPerPage = parseInt(parameters.params.PICKUPS_PER_PAGE);

			this.options.showWarnings = !!parameters.showWarnings;
			this.options.propertyValidation = !!parameters.propertyValidation;
			this.options.priceDiffWithLastTime = false;

			this.options.pickUpMap = parameters.pickUpMap;
			this.options.propertyMap = parameters.propertyMap;

			this.options.totalPriceChanged = false;

			if(!this.result.IS_AUTHORIZED || typeof this.result.LAST_ORDER_DATA.FAIL !== 'undefined')
				this.initFirstSection();

			this.initOptions();
			this.editOrder();
			this.bindEvents();

			this.orderBlockNode.removeAttribute('style');
			this.basketBlockScrollCheck();

			if(this.params.USE_ENHANCED_ECOMMERCE === 'Y') {
				this.setAnalyticsDataLayer('checkout');
			}

			if(this.params.USER_CONSENT === 'Y') {
				this.initUserConsent();
			}
		},

		//Send ajax request with order data and executes callback by action
		sendRequest: function(action, actionData) {
			if(!this.startLoader())
				return;

			this.firstLoad = false;

			action = BX.type.isNotEmptyString(action) ? action : 'refreshOrderAjax';

			if(action === 'saveOrderAjax') {
				var data = {
					via_ajax: 'Y',
					action: 'saveOrderAjax',
					sessid: BX.bitrix_sessid(),
					SITE_ID: this.siteId,
					signedParamsString: this.signedParamsString
				};

				var form = BX('bx-soa-order-form');
				if(!!form) {
					var inputSessid = form.querySelector('input[type=hidden][name=sessid]');
					if(!!inputSessid)
						inputSessid.value = BX.bitrix_sessid();

					if(!!this.params.PHONE_MASK) {
						var props = form.querySelectorAll('.bx-soa-customer-field[data-property-id-row]');
						for(var i = 0; i < props.length; i++) {
							var id = props[i].getAttribute('data-property-id-row');
							if(this.iti[id]) {
								var input = props[i].querySelector('input[type=text]');
								if(!!input)
									data[input.name] = this.iti[id].getNumber();
							}
						}
					}
				}
				
				BX.ajax.submitAjax(
					BX('bx-soa-order-form'),
					{
						url: this.ajaxUrl,
						method: 'POST',
						dataType: 'json',
						data: data,
						onsuccess: BX.proxy(this.saveOrderWithJson, this),
						onfailure: BX.proxy(this.handleNotRedirected, this)
					}
				);
			} else {
				BX.ajax({
					method: 'POST',
					dataType: 'json',
					url: this.ajaxUrl,
					data: this.getData(action, actionData),
					onsuccess: BX.delegate(function(result) {
						if(result.redirect && result.redirect.length)
							document.location.href = result.redirect;

						this.saveFiles();
						switch(action) {
							case 'refreshOrderAjax':
								this.refreshOrder(result);
								break;
							case 'confirmSmsCode':
							case 'showAuthForm':
								this.firstLoad = true;
								this.refreshOrder(result);
								break;
							case 'enterCoupon':
								if(result && result.order) {
									this.deliveryCachedInfo = [];
									this.refreshOrder(result);
								} else {
									this.addCoupon(result);
								}
								break;
							case 'removeCoupon':
								if(result && result.order) {
									this.deliveryCachedInfo = [];
									this.refreshOrder(result);
								} else {
									this.removeCoupon(result);
								}
								break;
						}
						BX.cleanNode(this.savedFilesBlockNode);
						this.endLoader();
					}, this),
					onfailure: BX.delegate(function(){
						this.endLoader();
					}, this)
				});
			}
		},

		getData: function(action, actionData) {
			var data = {
				order: this.getAllFormData(),
				sessid: BX.bitrix_sessid(),
				via_ajax: 'Y',
				SITE_ID: this.siteId,
				signedParamsString: this.signedParamsString
			};

			if(!!this.params.PHONE_MASK) {
				var form = BX('bx-soa-order-form');
				if(!!form) {
					var props = form.querySelectorAll('.bx-soa-customer-field[data-property-id-row]');
					for(var i = 0; i < props.length; i++) {
						var id = props[i].getAttribute('data-property-id-row');
						if(this.iti[id]) {
							var input = props[i].querySelector('input[type=text]');
							if(!!input)
								data.order[input.name] = this.iti[id].getNumber();
						}
					}
				}
			}

			data[this.params.ACTION_VARIABLE] = action;

			if(action === 'enterCoupon' || action === 'removeCoupon')
				data.coupon = actionData;

			return data;
		},

		getAllFormData: function() {
			var form = BX('bx-soa-order-form'),
				prepared = BX.ajax.prepareForm(form),
				i;

			for(i in prepared.data) {
				if(prepared.data.hasOwnProperty(i) && i == '') {
					delete prepared.data[i];
				}
			}

			return !!prepared && prepared.data ? prepared.data : {};
		},

		//Refreshes order via json data from ajax request
		refreshOrder: function(result) {
			if(result.error) {
				this.showError(this.mainErrorsNode, result.error);
				this.animateScrollTo(this.mainErrorsNode, 800, 20);
			} else if(result.order.SHOW_AUTH) {
				var animation = result.order.OK_MESSAGE && result.order.OK_MESSAGE.length || result.order.SMS_AUTH.TYPE === 'OK' ? 'bx-step-good' : 'bx-step-bad';
				this.addAnimationEffect(this.authBlockNode, animation);
				BX.merge(this.result, result.order);
				this.editAuthBlock();
				this.showAuthBlock();
				this.showErrors(result.order.ERROR, false);
				this.animateScrollTo(this.authBlockNode);
			} else {
				this.isPriceChanged(result);

				if(this.activeSectionId !== this.deliveryBlockNode.id)
					this.deliveryCachedInfo = [];

				this.result = result.order;
				this.prepareLocations(result.locations);
				this.locationsInitialized = false;
				this.maxWaitTimeExpired = false;
				this.pickUpMapFocused = false;
				this.deliveryLocationInfo = {};

				this.initialized = {};
				this.clearHiddenBlocks();

				this.initOptions();
				this.editOrder();
				this.mapsReady && this.initMaps();
				BX.saleOrderAjax && BX.saleOrderAjax.initDeferredControl();
			}

			return true;
		},

		saveOrderWithJson: function(result) {
			var redirected = false;
			
			if(result && result.order) {
				result = result.order;

				if(result.OFTAL_CAPTCHA) {
					this.result.OFTAL_CAPTCHA = result.OFTAL_CAPTCHA;
					this.refreshGuestCaptcha();
				}

				if(result.REDIRECT_URL) {
					if(this.params.USE_ENHANCED_ECOMMERCE === 'Y') {
						this.setAnalyticsDataLayer('purchase', result.ID);
					}

					(window.b24order=window.b24order||[]).push({id: result.ID, sum: this.result.TOTAL.ORDER_PRICE});

					redirected = true;

					if(this.siteId != this.defSiteId && this.objectId)
						BX.onGlobalCustomEvent('OnOrderSaved', [result.ID, result.REDIRECT_URL]);
					else
						location.href = result.REDIRECT_URL;
				} else if(result.SHOW_AUTH) {
					this.result.SHOW_AUTH = result.SHOW_AUTH;
					this.result.AUTH = result.AUTH;
					this.result.SMS_AUTH = result.SMS_AUTH;

					this.editAuthBlock();
					this.showAuthBlock();
					this.animateScrollTo(this.authBlockNode);
				} else {
					this.showErrors(result.ERROR, true, true);
				}
			}
			
			if(!redirected) {
				this.handleNotRedirected();
			}
		},

		handleNotRedirected: function() {
			this.endLoader();
			this.disallowOrderSave();
		},
			
		//Showing loader image with overlay.
		startLoader: function() {
			if(this.BXFormPosting === true)
				return false;

			this.BXFormPosting = true;

			if(!this.loadingScreen) {
				this.loadingScreen = new BX.PopupWindow('loading_screen', null, {
					overlay: {backgroundColor: 'white', opacity: 1},
					events: {
						onAfterPopupShow: BX.delegate(function(){
							BX.cleanNode(this.loadingScreen.popupContainer);
							BX.removeClass(this.loadingScreen.popupContainer, 'popup-window');
							this.loadingScreen.popupContainer.appendChild(
								BX.create('IMG', {props: {src: this.templateFolder + '/images/loader.gif'}})
							);
							this.loadingScreen.popupContainer.removeAttribute('style');
							this.loadingScreen.popupContainer.style.display = 'block';
						}, this)
					}
				});
				BX.addClass(this.loadingScreen.overlay.element, 'bx-step-opacity');
			}

			this.loadingScreen.overlay.element.style.opacity = '0';
			this.loadingScreen.show();
			this.loadingScreen.overlay.element.style.opacity = '0.6';

			return true;
		},

		//Hiding loader image with overlay.
		endLoader: function() {
			this.BXFormPosting = false;

			if(this.loadingScreen && this.loadingScreen.isShown()) {
				this.loadingScreen.close();
			}
		},

		htmlspecialcharsEx: function(str) {
			return str.replace(/&amp;/g, '&amp;amp;')
				.replace(/&lt;/g, '&amp;lt;').replace(/&gt;/g, '&amp;gt;')
				.replace(/&quot;/g, '&amp;quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
		},

		saveFiles: function() {
			if(this.result.ORDER_PROP && this.result.ORDER_PROP.properties) {
				var props = this.result.ORDER_PROP.properties, i, prop;
				for(i = 0; i < props.length; i++) {
					if(props[i].TYPE == 'FILE') {
						prop = this.orderBlockNode.querySelector('div[data-property-id-row="' + props[i].ID + '"]');
						if(prop)
							this.savedFilesBlockNode.appendChild(prop);
					}
				}
			}
		},

		//Animating scroll to certain node
		animateScrollTo: function(node, duration, shiftToTop) {
			if(!node)
				return;

			var scrollTop = BX.GetWindowScrollPos().scrollTop,
				orderBlockPos = BX.pos(this.orderBlockNode),
				ghostTop = BX.pos(node).top - (this.isMobile ? 50 : 0);

			if(shiftToTop)
				ghostTop -= parseInt(shiftToTop);

			if(ghostTop + window.innerHeight > orderBlockPos.bottom)
				ghostTop = orderBlockPos.bottom - window.innerHeight + 17;

			new BX.easing({
				duration: duration || 800,
				start: {scroll: scrollTop},
				finish: {scroll: ghostTop},
				transition: BX.easing.makeEaseOut(BX.easing.transitions.quad),
				step: BX.delegate(function(state) {
					window.scrollTo(0, state.scroll);
				}, this)
			}).animate();
		},

		checkKeyPress: function(event) {
			if(event.keyCode == 13) {
				var target = event.target || event.srcElement,
					send = target.getAttribute('data-send'),
					nextAttr, next;

				if(!send) {
					nextAttr = target.getAttribute('data-next');
					if(nextAttr) {
						next = this.orderBlockNode.querySelector('input[name=' + nextAttr + ']');
						next && next.focus();
					}

					return BX.PreventDefault(event);
				}
			}
		},

		getSizeString: function(maxSize, len) {
			var gbDivider = 1024 * 1024 * 1024,
				mbDivider = 1024 * 1024,
				kbDivider = 1024,
				str;

			maxSize = parseInt(maxSize);
			len = parseInt(len);

			if(maxSize > gbDivider)
				str = parseFloat(maxSize / gbDivider).toFixed(len) + ' Gb';
			else if(maxSize > mbDivider)
				str = parseFloat(maxSize / mbDivider).toFixed(len) + ' Mb';
			else if(maxSize > kbDivider)
				str = parseFloat(maxSize / kbDivider).toFixed(len) + ' Kb';
			else
				str = maxSize + ' B';

			return str;
		},

		getFileAccepts: function(accepts) {
			var arr = [],
				arAccepts = accepts.split(','),
				i, currentAccept;

			var mimeTypesMap = {
				json: 'application/json', javascript: 'application/javascript', 'octet-stream': 'application/octet-stream',
				ogg: 'application/ogg', pdf: 'application/pdf', zip: 'application/zip', gzip: 'application/gzip',
				aac: 'audio/aac', mp3: 'audio/mpeg', gif: 'image/gif', jpeg: 'image/jpeg', png: 'image/png', svg: 'image/svg+xml',
				tiff: 'image/tiff', css: 'text/css', csv: 'text/csv', html: 'text/html', plain: 'text/plain',
				php: 'text/php', xml: 'text/xml', mpeg: 'video/mpeg', mp4: 'video/mp4', quicktime: 'video/quicktime',
				flv: 'video/x-flv', doc: 'application/msword', docx: 'application/msword',
				xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.ms-excel'
			};

			for(i = 0; i < arAccepts.length; i++) {
				currentAccept = BX.util.trim(arAccepts[i]);
				currentAccept = mimeTypesMap[currentAccept] || currentAccept;
				arr.push(currentAccept);
			}

			return arr.join(',');
		},

		uniqueText: function(text, separator) {
			var phrases, i, output = [];

			text = text || '';
			separator = separator || '<br />';

			phrases = text.split(separator);
			phrases = BX.util.array_unique(phrases);

			for(i = 0; i < phrases.length; i++) {
				if(phrases[i] == '')
					continue;

				output.push(BX.util.trim(phrases[i]));
			}

			return output.join(separator);
		},

		getImageSources: function(item, key) {
			if(!item || !key || !item[key])
				return false;

			return {
				src_1x: item[key + '_SRC'],
				src_2x: item[key + '_SRC_2X'],
				src_orig: item[key + '_SRC_ORIGINAL']
			};
		},

		getErrorContainer: function(node) {
			if(!node)
				return;

			node.appendChild(
				BX.create('DIV', {props: {className: 'alert alert-error'}, style: {display: 'none'}})
			);
		},

		showError: function(node, msg, border) {
			if(BX.type.isArray(msg))
				msg = msg.join('<br />');

			var errorContainer = node.querySelector('.alert.alert-error'),
				animate;
			
			if(errorContainer && msg.length) {
				BX.cleanNode(errorContainer);
				errorContainer.innerHTML = msg;
				
				animate = !this.hasErrorSection[node.id];
				if(animate) {
					errorContainer.style.opacity = 0;
					errorContainer.style.display = 'block';
					new BX.easing({
						duration: 300,
						start: {opacity: 0},
						finish: {opacity: 100},
						transition: BX.easing.makeEaseOut(BX.easing.transitions.quad),
						step: function(state) {
							errorContainer.style.opacity = state.opacity / 100;
						},
						complete: function() {
							errorContainer.removeAttribute('style');
						}
					}).animate();
				} else {
					errorContainer.style.display = 'block';
				}

				if(!!border)
					BX.addClass(node, 'bx-step-error');
			}
		},

		showErrors: function(errors, scroll, showAll) {
			var errorNodes = this.orderBlockNode.querySelectorAll('div.alert.alert-error'),
				section, k, blockErrors;

			for(k = 0; k < errorNodes.length; k++) {
				section = BX.findParent(errorNodes[k], {className: 'bx-soa-section'});
				BX.removeClass(section, 'bx-step-error');
				errorNodes[k].style.display = 'none';
				BX.cleanNode(errorNodes[k]);
			}

			if(!errors || BX.util.object_keys(errors).length < 1)
				return;

			for(k in errors) {
				if(!errors.hasOwnProperty(k))
					continue;

				blockErrors = errors[k];
				switch(k.toUpperCase()) {
					case 'MAIN':
						this.showError(this.mainErrorsNode, blockErrors);
						this.animateScrollTo(this.mainErrorsNode, 800, 20);
						scroll = false;
						break;
					case 'AUTH':
						if(this.authBlockNode.style.display == 'none') {
							this.showError(this.mainErrorsNode, blockErrors, true);
							this.animateScrollTo(this.mainErrorsNode, 800, 20);
							scroll = false;
						} else
							this.showError(this.authBlockNode, blockErrors, true);
						break;
					case 'REGION':
						if(showAll || this.regionBlockNode.getAttribute('data-visited') === 'true') {
							this.showError(this.regionBlockNode, blockErrors, true);
							this.showError(this.regionHiddenBlockNode, blockErrors);
						}
						break;
					case 'DELIVERY':
						if(showAll || this.deliveryBlockNode.getAttribute('data-visited') === 'true') {
							this.showError(this.deliveryBlockNode, blockErrors, true);
							this.showError(this.deliveryHiddenBlockNode, blockErrors);
						}
						break;
					case 'PAY_SYSTEM':
						if(showAll || this.paySystemBlockNode.getAttribute('data-visited') === 'true') {
							this.showError(this.paySystemBlockNode, blockErrors, true);
							this.showError(this.paySystemHiddenBlockNode, blockErrors);
						}
						break;
					case 'PROPERTY':
						if(showAll || this.propsBlockNode.getAttribute('data-visited') === 'true') {
							this.showError(this.propsBlockNode, blockErrors, true);
							this.showError(this.propsHiddenBlockNode, blockErrors);
						}
						break;
				}
			}

			!!scroll && this.scrollToError();
		},

		showBlockErrors: function(node) {
			var errorNode = node.querySelector('div.alert.alert-error'),
				hiddenNode, errors;

			if(!errorNode)
				return;

			BX.removeClass(node, 'bx-step-error');
			errorNode.style.display = 'none';
			BX.cleanNode(errorNode);

			switch(node.id) {
				case this.regionBlockNode.id:
					hiddenNode = this.regionHiddenBlockNode;
					errors = this.result.ERROR.REGION;
					break;
				case this.deliveryBlockNode.id:
					hiddenNode = this.deliveryHiddenBlockNode;
					errors = this.result.ERROR.DELIVERY;
					break;
				case this.paySystemBlockNode.id:
					hiddenNode = this.paySystemHiddenBlockNode;
					errors = this.result.ERROR.PAY_SYSTEM;
					break;
				case this.propsBlockNode.id:
					hiddenNode = this.propsHiddenBlockNode;
					errors = this.result.ERROR.PROPERTY;
					break;
			}

			if(errors && BX.util.object_keys(errors).length) {
				this.showError(node, errors, true);
				this.showError(hiddenNode, errors);
			}
		},

		checkNotifications: function() {
			var informer = this.mainErrorsNode.querySelector('[data-type="informer"]'),
				success, sections, className, text, scrollTop, informerPos;

			if(informer) {
				if(this.firstLoad && this.result.IS_AUTHORIZED && typeof this.result.LAST_ORDER_DATA.FAIL === 'undefined') {
					sections = this.orderBlockNode.querySelectorAll('.bx-soa-section.bx-active');
					success = sections.length && sections[sections.length - 1].getAttribute('data-visited') == 'true';
					className = success ? 'success' : 'warning';
					text = (success ? this.params.MESS_SUCCESS_PRELOAD_TEXT : this.params.MESS_FAIL_PRELOAD_TEXT).split('#ORDER_BUTTON#').join(this.params.MESS_ORDER);

					informer.innerHTML = text;					
					BX.addClass(informer, 'alert alert-' + className);
					informer.style.display = 'block';
				} else if(BX.hasClass(informer, 'alert')) {
					scrollTop = BX.GetWindowScrollPos().scrollTop;
					informerPos = BX.pos(informer);

					new BX.easing({
						duration: 300,
						start: {opacity: 100},
						finish: {opacity: 0},
						transition: BX.easing.transitions.linear,
						step: function(state) {
							informer.style.opacity = state.opacity / 100;
						},
						complete: function() {
							if(scrollTop > informerPos.top)
								window.scrollBy(0, -(informerPos.height + 20));

							informer.style.display = 'none';
							BX.cleanNode(informer);
							informer.removeAttribute('class');
							informer.removeAttribute('style');
						}
					}).animate();
				}
			}
		},

		//Returns status of preloaded data from back-end for certain block
		checkPreload: function(node) {
			var status;

			switch(node.id) {
				case this.regionBlockNode.id:
					status = this.result.LAST_ORDER_DATA && this.result.LAST_ORDER_DATA.PERSON_TYPE;
					break;
				case this.paySystemBlockNode.id:
					status = this.result.LAST_ORDER_DATA && this.result.LAST_ORDER_DATA.PAY_SYSTEM;
					break;
				case this.deliveryBlockNode.id:
					status = this.result.LAST_ORDER_DATA && this.result.LAST_ORDER_DATA.DELIVERY;
					break;
				case this.pickUpBlockNode.id:
					status = this.result.LAST_ORDER_DATA && this.result.LAST_ORDER_DATA.PICK_UP;
					break;
				default:
					status = true;
			}

			return status;
		},

		checkBlockErrors: function(node) {
			var hiddenNode, errorNode, showError, showWarning, errorTooltips, i;

			if(hiddenNode = BX(node.id + '-hidden')) {
				errorNode = hiddenNode.querySelector('div.alert.alert-error');
				showError = errorNode && errorNode.style.display != 'none';
				showWarning = hiddenNode.querySelector('div.alert.alert-warning.alert-show');

				if(!showError) {
					errorTooltips = hiddenNode.querySelectorAll('div.bx-soa-tooltip');
					for(i = 0; i < errorTooltips.length; i++) {
						if(errorTooltips[i].getAttribute('data-state') == 'opened') {
							showError = true;
							break;
						}
					}
				}
			}

			if(showError)
				BX.addClass(node, 'bx-step-error');
			else if(showWarning)
				BX.addClass(node, 'bx-step-warning');
			else
				BX.removeClass(node, 'bx-step-error bx-step-warning');

			return !showError;
		},

		scrollToError: function() {
			var sections = this.orderBlockNode.querySelectorAll('div.bx-soa-section.bx-active'),
				i, errorNode;

			for(i in sections) {
				if(sections.hasOwnProperty(i)) {
					errorNode = sections[i].querySelector('.alert.alert-error');
					if(errorNode && errorNode.style.display != 'none') {
						this.animateScrollTo(sections[i]);
						break;
					}
				}
			}
		},

		showWarnings: function() {
			var sections = this.orderBlockNode.querySelectorAll('div.bx-soa-section.bx-active'),
				currentDelivery = this.getSelectedDelivery(),
				k, warningString;

			for(k = 0; k < sections.length; k++) {
				BX.removeClass(sections[k], 'bx-step-warning');

				if(sections[k].getAttribute('data-visited') == 'false')
					BX.removeClass(sections[k], 'bx-step-completed');
			}

			if(currentDelivery && currentDelivery.CALCULATE_ERRORS) {
				BX.addClass(this.deliveryBlockNode, 'bx-step-warning');

				warningString = this.params.MESS_DELIVERY_CALC_ERROR_TITLE;
				if(this.params.MESS_DELIVERY_CALC_ERROR_TEXT.length)
					warningString += '<br />' + this.params.MESS_DELIVERY_CALC_ERROR_TEXT;

				this.showBlockWarning(this.deliveryBlockNode, warningString);
				this.showBlockWarning(this.deliveryHiddenBlockNode, warningString);

				if(this.activeSectionId != this.deliveryBlockNode.id) {
					BX.addClass(this.deliveryBlockNode, 'bx-step-completed');
					BX.bind(this.deliveryBlockNode.querySelector('.alert.alert-warning'), 'click', BX.proxy(this.showByClick, this));
				}
			} else if(BX.hasClass(this.deliveryBlockNode, 'bx-step-warning') && this.activeSectionId != this.deliveryBlockNode.id) {
				BX.removeClass(this.deliveryBlockNode, 'bx-step-warning');
			}

			if(!this.result.WARNING || !this.options.showWarnings)
				return;

			for(k in this.result.WARNING) {
				if(this.result.WARNING.hasOwnProperty(k)) {
					switch(k.toUpperCase()) {
						case 'DELIVERY':
							if(this.deliveryBlockNode.getAttribute('data-visited') === 'true') {
								this.showBlockWarning(this.deliveryBlockNode, this.result.WARNING[k], true);
								this.showBlockWarning(this.deliveryHiddenBlockNode, this.result.WARNING[k], true);
							}
							break;
						case 'PAY_SYSTEM':
							if(this.paySystemBlockNode.getAttribute('data-visited') === 'true') {
								this.showBlockWarning(this.paySystemBlockNode, this.result.WARNING[k], true);
								this.showBlockWarning(this.paySystemHiddenBlockNode, this.result.WARNING[k], true);
							}
							break;
					}
				}
			}
		},

		notifyAboutWarnings: function(node) {
			if(!BX.type.isDomNode(node))
				return;

			switch(node.id) {
				case this.deliveryBlockNode.id:
					this.showBlockWarning(this.deliveryBlockNode, this.result.WARNING.DELIVERY, true);
					break;
				case this.paySystemBlockNode.id:
					this.showBlockWarning(this.paySystemBlockNode, this.result.WARNING.PAY_SYSTEM, true);
					break;
			}
		},

		showBlockWarning: function(node, warnings, hide) {
			var errorNode = node.querySelector('.alert.alert-error'),
				warnStr = '',
				i, warningNode, existedWarningNodes;

			if(errorNode) {
				if(BX.type.isString(warnings)) {
					warnStr = warnings;
				} else {
					for(i in warnings) {
						if(warnings.hasOwnProperty(i) && warnings[i]) {
							warnStr += warnings[i] + '<br>';
						}
					}
				}

				if(!warnStr) {
					return;
				}

				existedWarningNodes = node.querySelectorAll('.alert.alert-warning');
				for(i in existedWarningNodes) {
					if(existedWarningNodes.hasOwnProperty(i) && BX.type.isDomNode(existedWarningNodes[i])) {
						if(existedWarningNodes[i].innerHTML.indexOf(warnStr) !== -1) {
							return;
						}
					}
				}

				warningNode = BX.create('DIV', {
					props: {className: 'alert alert-warning' + (!!hide ? ' alert-hide' : ' alert-show')},
					html: warnStr
				});
				BX.prepend(warningNode, errorNode.parentNode);
				BX.addClass(node, 'bx-step-warning');
			}
		},

		showPagination: function(entity, node) {
			if(!node || !entity)
				return;

			var pagination, navigation = [], i,
				pageCounter, active,
				colorTheme, paginationNode;

			switch(entity) {
				case 'delivery':
					pagination = this.deliveryPagination; break;
				case 'paySystem':
					pagination = this.paySystemPagination; break;
				case 'pickUp':
					pagination = this.pickUpPagination; break;
			}

			if(pagination.pages.length > 1) {
				if(pagination.pageNumber > 1) {	
					navigation.push(
						BX.create('LI', {
							attrs: {
								'data-action': 'prev',
								'data-entity': entity
							},
							props: {className: 'first'},
							html: '<a href="">' + this.params.MESS_NAV_BACK + '</a>',
							events: {
								click: BX.proxy(this.doPagination, this)
							}
						})
					);
				}
				
				for(i = 0; i < pagination.pages.length; i++) {
					pageCounter = parseInt(i) + 1;
					active = pageCounter == pagination.pageNumber ? 'active' : '';

					navigation.push(
						BX.create('LI', {
							attrs: {
								'data-action': pageCounter,
								'data-entity': entity
							},
							props: {className: active},
							html: !!active ? '<span>' + pageCounter  + '</span>' : '<a href="">' + pageCounter  + '</a>',
							events: {
								click: BX.proxy(this.doPagination, this)
							}
						})
					);
				}

				if(pagination.pageNumber != pagination.pages.length) {
					navigation.push(
						BX.create('LI', {
							attrs: {
								'data-action': 'next',
								'data-entity': entity
							},							
							props: {className: 'last'},
							html: '<a href="">' + this.params.MESS_NAV_FORWARD + '</a>',
							events: {
								click: BX.proxy(this.doPagination, this)
							}
						})
					);
				}

				paginationNode = BX.create('UL', {
					props: {className: 'pagination bx-soa-pagination'},
					children: navigation
				});
				
				node.appendChild(BX.create('DIV', {props: {className: 'clr'}}));
				node.appendChild(paginationNode);
			}
		},

		doPagination: function(e) {
			var target = e.target || e.srcElement,
				node = target.tagName == 'LI' ? target : BX.findParent(target, {tagName: 'LI'}),
				page = node.getAttribute('data-action'),
				entity = node.getAttribute('data-entity'),
				pageNum;

			if(BX.hasClass(node, 'active'))
				return BX.PreventDefault(e);

			if(page == 'prev' || page == 'next') {
				pageNum = parseInt(BX.findParent(node).querySelector('.active').getAttribute('data-action'));
				page = page == 'next' ? ++pageNum : --pageNum;
			}

			if(entity == 'delivery')
				this.showDeliveryItemsPage(page);
			else if(entity == 'paySystem')
				this.showPaySystemItemsPage(page);
			else if(entity == 'pickUp')
				this.showPickUpItemsPage(page);

			return BX.PreventDefault(e);
		},

		showDeliveryItemsPage: function(page) {
			this.getCurrentPageItems('delivery', page);

			var selectedDelivery = this.getSelectedDelivery(), hidden,
				deliveryItemsContainer, k, deliveryItemNode;

			if(selectedDelivery && selectedDelivery.ID) {
				hidden = this.deliveryBlockNode.querySelector('input[type=hidden][name=DELIVERY_ID]');
				if(!hidden) {
					hidden = BX.create('INPUT', {
						props: {
							type: 'hidden',
							name: 'DELIVERY_ID',
							value: selectedDelivery.ID
						}
					})
				}
			}

			deliveryItemsContainer = this.deliveryBlockNode.querySelector('.bx-soa-pp-companies');
			BX.cleanNode(deliveryItemsContainer);

			if(BX.type.isDomNode(hidden))
				BX.prepend(hidden, BX.findParent(deliveryItemsContainer));

			for(k = 0; k < this.deliveryPagination.currentPage.length; k++) {
				deliveryItemNode = this.createDeliveryItem(this.deliveryPagination.currentPage[k]);
				deliveryItemsContainer.appendChild(deliveryItemNode);
			}

			this.showPagination('delivery', deliveryItemsContainer);
		},

		showPaySystemItemsPage: function(page) {
			this.getCurrentPageItems('paySystem', page);

			var selectedPaySystem = this.getSelectedPaySystem(), hidden,
				paySystemItemsContainer, k, paySystemItemNode;

			if(selectedPaySystem && selectedPaySystem.ID) {
				hidden = this.paySystemBlockNode.querySelector('input[type=hidden][name=PAY_SYSTEM_ID]');
				if(!hidden) {
					hidden = BX.create('INPUT', {
						props: {
							type: 'hidden',
							name: 'PAY_SYSTEM_ID',
							value: selectedPaySystem.ID
						}
					})
				}
			}

			paySystemItemsContainer = this.paySystemBlockNode.querySelector('.bx-soa-pp-companies');
			BX.cleanNode(paySystemItemsContainer);

			if(BX.type.isDomNode(hidden))
				BX.prepend(hidden, BX.findParent(paySystemItemsContainer));

			if(this.result.PAY_FROM_ACCOUNT == 'Y') {
				paySystemItemNode = this.getInnerPaySystem();
				paySystemItemsContainer.appendChild(paySystemItemNode);
			}

			for(k = 0; k < this.paySystemPagination.currentPage.length; k++) {
				paySystemItemNode = this.createPaySystemItem(this.paySystemPagination.currentPage[k]);
				paySystemItemsContainer.appendChild(paySystemItemNode);
			}

			this.showPagination('paySystem', paySystemItemsContainer);
		},

		showPickUpItemsPage: function(page) {
			this.getCurrentPageItems('pickUp', page);
			this.editPickUpList(false);
		},

		getCurrentPageItems: function(entity, page) {
			if(!entity || typeof page === 'undefined')
				return;

			var pagination, perPage;

			switch(entity) {
				case 'delivery':
					pagination = this.deliveryPagination;
					perPage = this.options.deliveriesPerPage;
					break;
				case 'paySystem':
					pagination = this.paySystemPagination;
					perPage = this.options.paySystemsPerPage;
					break;
				case 'pickUp':
					pagination = this.pickUpPagination;
					perPage = this.options.pickUpsPerPage;
					break;
			}

			if(pagination && perPage > 0) {
				if(page <= 0 || page > pagination.pages.length)
					return;

				pagination.pageNumber = page;
				pagination.currentPage = pagination.pages.slice(pagination.pageNumber - 1, pagination.pageNumber)[0];
			}
		},

		initPropsListForLocation: function() {
			if(BX.saleOrderAjax && this.result.ORDER_PROP && this.result.ORDER_PROP.properties) {
				var i, k, curProp, attrObj;

				BX.saleOrderAjax.cleanUp();

				for(i = 0; i < this.result.ORDER_PROP.properties.length; i++) {
					curProp = this.result.ORDER_PROP.properties[i];

					if(curProp.TYPE == 'LOCATION' && curProp.MULTIPLE == 'Y' && curProp.IS_LOCATION != 'Y') {
						for(k = 0; k < this.locations[curProp.ID].length; k++) {
							BX.saleOrderAjax.addPropertyDesc({
								id: curProp.ID + '_' + k,
								attributes: {
									id: curProp.ID + '_' + k,
									type: curProp.TYPE,
									valueSource: curProp.SOURCE == 'DEFAULT' ? 'default' : 'form'
								}
							});
						}
					} else {
						attrObj = {
							id: curProp.ID,
							type: curProp.TYPE,
							valueSource: curProp.SOURCE == 'DEFAULT' ? 'default' : 'form'
						};

						if(!this.deliveryLocationInfo.city && parseInt(curProp.INPUT_FIELD_LOCATION) > 0) {
							attrObj.altLocationPropId = parseInt(curProp.INPUT_FIELD_LOCATION);
							this.deliveryLocationInfo.city = curProp.INPUT_FIELD_LOCATION;
						}

						if(!this.deliveryLocationInfo.loc && curProp.IS_LOCATION == 'Y')
							this.deliveryLocationInfo.loc = curProp.ID;

						if(!this.deliveryLocationInfo.zip && curProp.IS_ZIP == 'Y') {
							attrObj.isZip = true;
							this.deliveryLocationInfo.zip = curProp.ID;
						}

						BX.saleOrderAjax.addPropertyDesc({
							id: curProp.ID,
							attributes: attrObj
						});
					}
				}
			}
		},

		//Binds main events for scrolling/resizing
		bindEvents: function() {
			BX.bind(this.orderSaveBlockNode.querySelector('[data-save-button]'), 'click', BX.proxy(this.clickOrderSaveAction, this));
			BX.bind(window, 'scroll', BX.proxy(this.totalBlockScrollCheck, this));
			BX.bind(window, 'resize', BX.throttle(function(){
				this.totalBlockResizeCheck();				
				this.basketBlockScrollCheck();
				this.mapsReady && this.resizeMapContainers();
			}, 50, this));
			BX.addCustomEvent('onDeliveryExtraServiceValueChange', BX.proxy(this.sendRequest, this));
			BX.addCustomEvent('OnOrderSaved', BX.delegate(function(orderNumber, redirectUrl) {
				BX.ajax({
					url: '/bitrix/components/altop/sale.basket.basket/templates/.default/ajax.php',
					method: 'POST',
					dataType: 'json',
					timeout: 60,
					data: {							
						action: 'orderSaved',
						orderNumber: orderNumber,
						objectId: this.objectId,
						siteId: BX.message('SITE_ID'),
						languageId: BX.message('LANGUAGE_ID')
					},
					onsuccess: function(result) {
						BX.onGlobalCustomEvent('OnOrderSavedBasketChange', [result]);

						location.href = redirectUrl;
					}
				});
			}, this));
		},

		initFirstSection: function() {
			var firstSection = this.orderBlockNode.querySelector('.bx-soa-section.bx-active');
			BX.addClass(firstSection, 'bx-selected');
			this.activeSectionId = firstSection.id;
		},

		initOptions: function() {
			var headers, i, total;

			this.initPropsListForLocation();

			this.propertyCollection = new BX.Sale.PropertyCollection(BX.merge({publicMode: true}, this.result.ORDER_PROP));
			this.fadedPropertyCollection = new BX.Sale.PropertyCollection(BX.merge({publicMode: true}, this.result.ORDER_PROP));

			if(this.options.propertyValidation)
				this.initValidation();

			this.initPagination();

			this.options.showPreviewPicInBasket = false;
			this.options.showDetailPicInBasket = false;
			this.options.showPropsInBasket = false;
			this.options.showPriceNotesInBasket = false;

			if(this.result.GRID && this.result.GRID.HEADERS) {
				headers = this.result.GRID.HEADERS;
				for(i = 0; i < headers.length; i++) {
					if(headers[i].id === 'PREVIEW_PICTURE')
						this.options.showPreviewPicInBasket = true;

					if(headers[i].id === 'DETAIL_PICTURE')
						this.options.showDetailPicInBasket = true;

					if(headers[i].id === 'PROPS')
						this.options.showPropsInBasket = true;

					if(headers[i].id === 'NOTES')
						this.options.showPriceNotesInBasket = true;
				}
			}

			if(this.result.GRID && this.result.GRID.ROWS) {
				var hasOldPrice = false,
					basketBasePrice = parseFloat(this.result.TOTAL.ORDER_PRICE) + parseFloat(this.result.TOTAL.DISCOUNT_PRICE);
				
				for(var j in this.result.GRID.ROWS) {
					if(this.result.GRID.ROWS.hasOwnProperty(j)) {
						var data = this.result.GRID.ROWS[j].data;
						if(data.PROPERTY_OLD_PRICE_VALUE && data.PROPERTY_OLD_PRICE_VALUE.length && data.DISCOUNT_PRICE_PERCENT == 0) {
							if(!hasOldPrice)
								hasOldPrice = true;							
							
							data.BASE_PRICE = data.PROPERTY_OLD_PRICE_VALUE;
							data.BASE_PRICE_FORMATED = BX.Currency.currencyFormat(data.BASE_PRICE, data.CURRENCY, true);							
							
							data.DISCOUNT_PRICE = (parseFloat(data.BASE_PRICE) - parseFloat(data.PRICE)).toString();
							data.DISCOUNT_PRICE_PERCENT = (Math.round(100 * parseFloat(data.DISCOUNT_PRICE) / parseFloat(data.BASE_PRICE))).toString();
							data.DISCOUNT_PRICE_PERCENT_FORMATED = data.DISCOUNT_PRICE_PERCENT + '%';
							
							data.SUM_BASE = (parseFloat(data.BASE_PRICE) * parseFloat(data.QUANTITY)).toString();
							data.SUM_BASE_FORMATED = BX.Currency.currencyFormat(data.SUM_BASE, data.CURRENCY, true);

							basketBasePrice += parseFloat(data.DISCOUNT_PRICE) * parseFloat(data.QUANTITY);
						} else if(data.CUSTOM_PRICE == 'Y') {
							data.DISCOUNT_PRICE = (parseFloat(data.BASE_PRICE) - parseFloat(data.PRICE)).toString();
							data.DISCOUNT_PRICE_PERCENT = (Math.round(100 * parseFloat(data.DISCOUNT_PRICE) / parseFloat(data.BASE_PRICE))).toString();
							data.DISCOUNT_PRICE_PERCENT_FORMATED = data.DISCOUNT_PRICE_PERCENT + '%';
						}
					}
				}
				
				if(hasOldPrice) {
					this.result.TOTAL.PRICE_WITHOUT_DISCOUNT_VALUE = basketBasePrice.toString();
					this.result.TOTAL.PRICE_WITHOUT_DISCOUNT = BX.Currency.currencyFormat(this.result.TOTAL.PRICE_WITHOUT_DISCOUNT_VALUE, this.currency, true);

					this.result.TOTAL.DISCOUNT_PRICE = (parseFloat(this.result.TOTAL.PRICE_WITHOUT_DISCOUNT_VALUE) - parseFloat(this.result.TOTAL.ORDER_PRICE)).toString();
					this.result.TOTAL.DISCOUNT_PRICE_FORMATED = BX.Currency.currencyFormat(this.result.TOTAL.DISCOUNT_PRICE, this.currency, true);
				}
			}
			
			if(this.result.TOTAL) {
				total = this.result.TOTAL;
				this.options.showOrderWeight = total.ORDER_WEIGHT && parseFloat(total.ORDER_WEIGHT) > 0;
				this.options.showPriceWithoutDiscount = parseFloat(total.ORDER_PRICE) < parseFloat(total.PRICE_WITHOUT_DISCOUNT_VALUE);
				this.options.showDiscountPrice = total.DISCOUNT_PRICE && parseFloat(total.DISCOUNT_PRICE) > 0;
				this.options.showTaxList = total.TAX_LIST && total.TAX_LIST.length;
				this.options.showPayedFromInnerBudget = total.PAYED_FROM_ACCOUNT_FORMATED && total.PAYED_FROM_ACCOUNT_FORMATED.length;
			}
		},

		reachGoal: function(goal, section) {
			var counter = this.params.YM_GOALS_COUNTER || '',
				useGoals = this.params.USE_YM_GOALS == 'Y' && typeof window['yaCounter' + counter] !== 'undefined',
				goalId;

			if(useGoals) {
				goalId = this.getGoalId(goal, section);
				window['yaCounter' + counter].reachGoal(goalId);
			}
		},

		getGoalId: function(goal, section) {
			if(!goal)
				return '';

			if(goal == 'initialization')
				return this.params.YM_GOALS_INITIALIZE;

			if(goal == 'order')
				return this.params.YM_GOALS_SAVE_ORDER;

			var goalId = '',
				isEdit = goal == 'edit';

			if(!section || !section.id)
				return '';

			switch(section.id) {
				case this.basketBlockNode.id:
					goalId = isEdit ? this.params.YM_GOALS_EDIT_BASKET : this.params.YM_GOALS_NEXT_BASKET; break;
				case this.regionBlockNode.id:
					goalId = isEdit ? this.params.YM_GOALS_EDIT_REGION : this.params.YM_GOALS_NEXT_REGION; break;
				case this.paySystemBlockNode.id:
					goalId = isEdit ? this.params.YM_GOALS_EDIT_PAY_SYSTEM : this.params.YM_GOALS_NEXT_PAY_SYSTEM; break;
				case this.deliveryBlockNode.id:
					goalId = isEdit ? this.params.YM_GOALS_EDIT_DELIVERY : this.params.YM_GOALS_NEXT_DELIVERY; break;
				case this.pickUpBlockNode.id:
					goalId = isEdit ? this.params.YM_GOALS_EDIT_PICKUP : this.params.YM_GOALS_NEXT_PICKUP; break;
				case this.propsBlockNode.id:
					goalId = isEdit ? this.params.YM_GOALS_EDIT_PROPERTIES : this.params.YM_GOALS_NEXT_PROPERTIES; break;
			}

			return goalId;
		},

		isPriceChanged: function(result) {
			var priceBefore = this.result.TOTAL.ORDER_TOTAL_LEFT_TO_PAY === null || this.result.TOTAL.ORDER_TOTAL_LEFT_TO_PAY === ''
					? this.result.TOTAL.ORDER_TOTAL_PRICE
					: this.result.TOTAL.ORDER_TOTAL_LEFT_TO_PAY,
				priceAfter = result.order.TOTAL.ORDER_TOTAL_LEFT_TO_PAY === null ? result.order.TOTAL.ORDER_TOTAL_PRICE : result.order.TOTAL.ORDER_TOTAL_LEFT_TO_PAY;

			this.options.totalPriceChanged = parseFloat(priceBefore) != parseFloat(priceAfter);
		},

		initValidation: function() {
			if(!this.result.ORDER_PROP || !this.result.ORDER_PROP.properties)
				return;

			var properties = this.result.ORDER_PROP.properties,
				obj = {}, i;

			for(i in properties) {
				if(properties.hasOwnProperty(i))
					obj[properties[i].ID] = properties[i];
			}

			this.validation.properties = obj;
		},

		initPagination: function() {
			var arReserve, pages, arPages, i;

			if(this.result.DELIVERY) {
				this.result.DELIVERY = this.getDeliverySortedArray(this.result.DELIVERY);

				if(this.options.deliveriesPerPage > 0 && this.result.DELIVERY.length > this.options.deliveriesPerPage) {
					arReserve = this.result.DELIVERY.slice();
					pages = Math.ceil(arReserve.length / this.options.deliveriesPerPage);
					arPages = [];

					for(i = 0; i < pages; i++) {
						arPages.push(arReserve.splice(0, this.options.deliveriesPerPage));
					}
					this.deliveryPagination.pages = arPages;

					for(i = 0; i < this.result.DELIVERY.length; i++) {
						if(this.result.DELIVERY[i].CHECKED == 'Y') {
							this.deliveryPagination.pageNumber = Math.ceil(++i / this.options.deliveriesPerPage);
							break;
						}
					}

					this.deliveryPagination.pageNumber = this.deliveryPagination.pageNumber || 1;
					this.deliveryPagination.currentPage = arPages.slice(this.deliveryPagination.pageNumber - 1, this.deliveryPagination.pageNumber)[0];
					this.deliveryPagination.show = true
				} else {
					this.deliveryPagination.pageNumber = 1;
					this.deliveryPagination.currentPage = this.result.DELIVERY;
					this.deliveryPagination.show = false;
				}
			}

			if(this.result.PAY_SYSTEM) {
				if(this.options.paySystemsPerPage > 0 && this.result.PAY_SYSTEM.length > this.options.paySystemsPerPage) {
					arReserve = this.result.PAY_SYSTEM.slice();
					pages = Math.ceil(arReserve.length / this.options.paySystemsPerPage);
					arPages = [];

					for(i = 0; i < pages; i++) {
						arPages.push(arReserve.splice(0, this.options.paySystemsPerPage));
					}
					this.paySystemPagination.pages = arPages;

					for(i = 0; i < this.result.PAY_SYSTEM.length; i++) {
						if(this.result.PAY_SYSTEM[i].CHECKED == 'Y') {
							this.paySystemPagination.pageNumber = Math.ceil(++i / this.options.paySystemsPerPage);
							break;
						}
					}

					this.paySystemPagination.pageNumber = this.paySystemPagination.pageNumber || 1;
					this.paySystemPagination.currentPage = arPages.slice(this.paySystemPagination.pageNumber - 1, this.paySystemPagination.pageNumber)[0];
					this.paySystemPagination.show = true
				} else {
					this.paySystemPagination.pageNumber = 1;
					this.paySystemPagination.currentPage = this.result.PAY_SYSTEM;
					this.paySystemPagination.show = false;
				}
			}
		},

		initPickUpPagination: function() {
			var usePickUpPagination = false,
				usePickUp = false,
				stores, i = 0,
				arReserve, pages, arPages;

			if(this.options.pickUpsPerPage >= 0 && this.result.DELIVERY) {
				for(i = 0; i < this.result.DELIVERY.length; i++) {
					if(this.result.DELIVERY[i].CHECKED === 'Y' && this.result.DELIVERY[i].STORE_MAIN) {
						usePickUp = this.result.DELIVERY[i].STORE_MAIN.length > 0;
						usePickUpPagination = this.result.DELIVERY[i].STORE_MAIN.length > this.options.pickUpsPerPage;
						if(usePickUp)
							stores = this.getPickUpInfoArray(this.result.DELIVERY[i].STORE_MAIN);
						break;
					}
				}
			}

			if(usePickUp) {
				if(this.options.pickUpsPerPage > 0 && usePickUpPagination) {
					arReserve = stores.slice();
					pages = Math.ceil(arReserve.length / this.options.pickUpsPerPage);
					arPages = [];

					for(i = 0; i < pages; i++)
						arPages.push(arReserve.splice(0, this.options.pickUpsPerPage));

					this.pickUpPagination.pages = arPages;

					for(i = 0; i < stores.length; i++) {
						if(!this.result.BUYER_STORE || stores[i].ID == this.result.BUYER_STORE) {
							this.pickUpPagination.pageNumber = Math.ceil(++i / this.options.pickUpsPerPage);
							break;
						}
					}

					if(!this.pickUpPagination.pageNumber)
						this.pickUpPagination.pageNumber = 1;

					this.pickUpPagination.currentPage = arPages.slice(this.pickUpPagination.pageNumber - 1, this.pickUpPagination.pageNumber)[0];
					this.pickUpPagination.show = true
				} else {
					this.pickUpPagination.pageNumber = 1;
					this.pickUpPagination.currentPage = stores;
					this.pickUpPagination.show = false;
				}
			}
		},

		prepareLocations: function(locations) {
			this.locations = {};
			this.cleanLocations = {};

			var temporaryLocations,
				i, k, output;

			if(BX.util.object_keys(locations).length) {
				for(i in locations) {
					if(!locations.hasOwnProperty(i))
						continue;

					this.locationsTemplate = locations[i].template || '';
					temporaryLocations = [];
					output = locations[i].output;

					if(output.clean) {
						this.cleanLocations[i] = BX.processHTML(output.clean, false);
						delete output.clean;
					}

					for(k in output) {
						if(output.hasOwnProperty(k)) {
							temporaryLocations.push({
								output: BX.processHTML(output[k], false),
								showAlt: locations[i].showAlt,
								lastValue: locations[i].lastValue,
								coordinates: locations[i].coordinates || false
							});
						}
					}

					this.locations[i] = temporaryLocations;
				}
			}
		},

		locationsCompletion: function() {
			var i, locationNode, clearButton, inputStep, inputSearch,
				arProperty, data, section;

			this.locationsInitialized = true;
			this.fixLocationsStyle(this.regionBlockNode, this.regionHiddenBlockNode);
			this.fixLocationsStyle(this.propsBlockNode, this.propsHiddenBlockNode);

			for(i in this.locations) {
				if(!this.locations.hasOwnProperty(i))
					continue;

				locationNode = this.orderBlockNode.querySelector('div[data-property-id-row="' + i + '"]');
				if(!locationNode)
					continue;

				clearButton = locationNode.querySelector('div.bx-ui-sls-clear');
				inputStep = locationNode.querySelector('div.bx-ui-slst-pool');
				inputSearch = locationNode.querySelector('input.bx-ui-sls-fake[type=text]');

				locationNode.removeAttribute('style');
				this.bindValidation(i, locationNode);
				if(clearButton) {
					BX.bind(clearButton, 'click', function(e){
						var target = e.target || e.srcElement,
							parent = BX.findParent(target, {tagName: 'DIV', className: 'form-group'}),
							locationInput;

						if(parent)
							locationInput = parent.querySelector('input.bx-ui-sls-fake[type=text]');

						if(locationInput)
							BX.fireEvent(locationInput, 'keyup');
					});
				}

				if(!this.firstLoad && this.options.propertyValidation) {
					if(inputStep) {
						arProperty = this.validation.properties[i];
						data = this.getValidationData(arProperty, locationNode);
						section = BX.findParent(locationNode, {className: 'bx-soa-section'});

						if(section && section.getAttribute('data-visited') == 'true')
							this.isValidProperty(data);
					}

					if(inputSearch)
						BX.fireEvent(inputSearch, 'keyup');
				}
			}

			if(this.firstLoad && this.result.IS_AUTHORIZED && typeof this.result.LAST_ORDER_DATA.FAIL === 'undefined') {
				this.showActualBlock();
			} else if(!this.result.SHOW_AUTH) {
				this.changeVisibleContent();
			}

			this.checkNotifications();

			if(this.activeSectionId !== this.regionBlockNode.id)
				this.editFadeRegionContent(this.regionBlockNode.querySelector('.bx-soa-section-content'));

			if(this.activeSectionId != this.propsBlockNode.id)
				this.editFadePropsContent(this.propsBlockNode.querySelector('.bx-soa-section-content'));
		},

		fixLocationsStyle: function(section, hiddenSection) {
			if(!section || !hiddenSection)
				return;

			var regionActive = this.activeSectionId == section.id ? section : hiddenSection,
				locationSearchInputs, locationStepInputs, i;

			locationSearchInputs = regionActive.querySelectorAll('div.bx-sls div.dropdown-block.bx-ui-sls-input-block');
			locationStepInputs = regionActive.querySelectorAll('div.bx-slst div.dropdown-block.bx-ui-slst-input-block');

			if(locationSearchInputs.length)
				for(i = 0; i < locationSearchInputs.length; i++)
					BX.addClass(locationSearchInputs[i], 'form-control');

			if(locationStepInputs.length)
				for(i = 0; i < locationStepInputs.length; i++)
					BX.addClass(locationStepInputs[i], 'form-control');
		},

		//Order saving action with validation. Doesn't send request while have errors
		clickOrderSaveAction: function(event) {
			if(!this.isValidForm()) {
				return BX.PreventDefault(event);
			}

			if(this.params.USER_CONSENT === 'Y' && BX.UserConsent) {
				if(!this.userConsentControl) {
					this.userConsentControl = BX.UserConsent.load(this.orderBlockNode);
				}

				if(this.userConsentControl && !this.userConsentControl.inputNode.checked) {
					this.disallowOrderSave();
					BX.UserConsent.check(this.userConsentControl);
					return BX.PreventDefault(event);
				}
			}

			if(!this.isGuestCaptchaFilled()) {
				this.showGuestCaptchaError();
				return BX.PreventDefault(event);
			}

			this.allowOrderSave();

			if(this.params.USER_CONSENT === 'Y' && BX.UserConsent) {
				BX.onCustomEvent('bx-soa-order-save', []);
			} else {
				this.doSaveAction();
			}

			return BX.PreventDefault(event);
		},

		doSaveAction: function() {
			if(this.isOrderSaveAllowed()) {
				this.reachGoal('order');
				this.sendRequest('saveOrderAjax');
			}
		},

		//Hiding current block node and showing next available block node
		clickNextAction: function(event) {
			var target = event.target || event.srcElement,
				actionSection = BX.findParent(target, {className : "bx-active"}),
				section = this.getNextSection(actionSection),
				allSections, titleNode, editStep;

			this.reachGoal('next', actionSection);

			if((!this.result.IS_AUTHORIZED || typeof this.result.LAST_ORDER_DATA.FAIL !== 'undefined') && section.next.getAttribute('data-visited') == 'false') {
				titleNode = section.next.querySelector('.bx-soa-section-title-container');
				BX.bind(titleNode, 'click', BX.proxy(this.showByClick, this));
				editStep = section.next.querySelector('.bx-soa-section-edit');
				if(editStep)
					editStep.style.display = '';

				allSections = this.orderBlockNode.querySelectorAll('.bx-soa-section.bx-active');
				if(section.next.id == allSections[allSections.length - 1].id)
					this.switchOrderSaveButtons(true);
			}

			this.fade(actionSection, section.next);
			this.show(section.next);

			return BX.PreventDefault(event);
		},

		//Hiding current block node and showing previous available block node
		clickPrevAction: function(event) {
			var target = event.target || event.srcElement,
				actionSection = BX.findParent(target, {className: "bx-active"}),
				section = this.getPrevSection(actionSection);

			this.fade(actionSection);
			this.show(section.next);
			this.animateScrollTo(section.next, 800);
			return BX.PreventDefault(event);
		},

		//Showing authentication block node
		showAuthBlock: function() {
			var showNode = this.authBlockNode,
				fadeNode = BX(this.activeSectionId);

			if(!showNode || BX.hasClass(showNode, 'bx-selected'))
				return;

			fadeNode && this.fade(fadeNode);
			this.show(showNode);
		},

		//Hiding authentication block node
		closeAuthBlock: function() {
			var actionSection = this.authBlockNode,
				nextSection = this.getNextSection(actionSection).next;

			this.fade(actionSection);
			BX.cleanNode(BX(nextSection.id + '-hidden'));
			this.show(nextSection);
		},

		//Checks possibility to skip section
		shouldSkipSection: function(section) {
			var skip = false;

			if(this.params.SKIP_USELESS_BLOCK === 'Y') {
				if(section.id === this.pickUpBlockNode.id) {
					var delivery = this.getSelectedDelivery();
					if(delivery) {
						skip = this.getPickUpInfoArray(delivery.STORE).length === 1;
					}
				}

				if(section.id === this.deliveryBlockNode.id) {
					skip = this.result.DELIVERY && this.result.DELIVERY.length === 1 && this.result.DELIVERY[0].EXTRA_SERVICES.length === 0 && !this.result.DELIVERY[0].CALCULATE_ERRORS;
				}

				if(section.id === this.paySystemBlockNode.id) {
					skip = this.result.PAY_SYSTEM && this.result.PAY_SYSTEM.length === 1 && this.result.PAY_FROM_ACCOUNT !== 'Y';
				}
			}

			return skip;
		},

		//Returns next available block node (node skipped while have one pay system, delivery or pick up)
		getNextSection: function(actionSection, skippedSection) {
			if(!this.orderBlockNode || !actionSection)
				return {};

			var allSections = this.orderBlockNode.querySelectorAll('.bx-soa-section.bx-active'),
				nextSection, i;

			for(i = 0; i < allSections.length; i++) {
				if(allSections[i].id === actionSection.id && allSections[i + 1]) {
					nextSection = allSections[i + 1];

					if(this.shouldSkipSection(nextSection)) {
						this.markSectionAsCompleted(nextSection);

						return this.getNextSection(nextSection, nextSection);
					}

					return {
						prev: actionSection,
						next: nextSection,
						skip: skippedSection
					};
				}
			}

			return {next: actionSection};
		},

		markSectionAsCompleted: function(section) {
			var titleNode;

			if((!this.result.IS_AUTHORIZED || typeof this.result.LAST_ORDER_DATA.FAIL !== 'undefined') && section.getAttribute('data-visited') === 'false') {
				this.changeVisibleSection(section, true);
				titleNode = section.querySelector('.bx-soa-section-title-container');
				BX.bind(titleNode, 'click', BX.proxy(this.showByClick, this));
			}

			section.setAttribute('data-visited', 'true');
			BX.addClass(section, 'bx-step-completed');
			BX.remove(section.querySelector('.alert.alert-warning.alert-hide'));
			this.checkBlockErrors(section);
		},

		//Returns previous available block node (node skipped while have one pay system, delivery or pick up)
		getPrevSection: function(actionSection) {
			if(!this.orderBlockNode || !actionSection)
				return {};

			var allSections = this.orderBlockNode.querySelectorAll('.bx-soa-section.bx-active'),
				prevSection, i;

			for(i = 0; i < allSections.length; i++) {
				if(allSections[i].id === actionSection.id && allSections[i - 1]) {
					prevSection = allSections[i - 1];

					if(this.shouldSkipSection(prevSection)) {
						this.markSectionAsCompleted(prevSection);

						return this.getPrevSection(prevSection);
					}

					return {
						prev: actionSection,
						next: prevSection
					};
				}
			}

			return {next: actionSection};
		},

		addAnimationEffect: function(node, className, timeout) {
			if(!node || !className)
				return;

			if(this.timeOut[node.id]) {
				clearTimeout(this.timeOut[node.id].timer);
				BX.removeClass(node, this.timeOut[node.id].className);
			}

			setTimeout(function(){BX.addClass(node, className)}, 10);
			this.timeOut[node.id] = {
				className: className,
				timer: setTimeout(
					BX.delegate(function() {
						BX.removeClass(node, className);
						delete this.timeOut[node.id];
					}, this),
					timeout || 5000)
			};
		},

		//Replacing current active block node with generated fade block node
		fade: function(node, nextSection) {
			if(!node || !node.id || this.activeSectionId != node.id)
				return;

			this.hasErrorSection[node.id] = false;

			var objHeightOrig = node.offsetHeight,
				objHeight;

			switch(node.id) {
				case this.authBlockNode.id:
					this.authBlockNode.style.display = 'none';
					BX.removeClass(this.authBlockNode, 'bx-active');
					break;
				case this.basketBlockNode.id:
					this.editFadeBasketBlock();
					break;
				case this.regionBlockNode.id:
					this.editFadeRegionBlock();
					break;
				case this.paySystemBlockNode.id:
					BX.remove(this.paySystemBlockNode.querySelector('.alert.alert-warning.alert-hide'));
					this.editFadePaySystemBlock();
					break;
				case this.deliveryBlockNode.id:
					BX.remove(this.deliveryBlockNode.querySelector('.alert.alert-warning.alert-hide'));
					this.editFadeDeliveryBlock();
					break;
				case this.pickUpBlockNode.id:
					this.editFadePickUpBlock();
					break;
				case this.propsBlockNode.id:
					this.editFadePropsBlock();
					break;
			}

			BX.addClass(node, 'bx-step-completed');
			BX.removeClass(node, 'bx-selected');

			objHeight = node.offsetHeight;
			node.style.height = objHeightOrig + 'px';

			//calculations of scrolling animation
			if(nextSection) {
				var windowScrollTop = BX.GetWindowScrollPos().scrollTop,
					orderPos = BX.pos(this.orderBlockNode),
					nodePos = BX.pos(node),
					diff, scrollTo, nextSectionHeightBefore, nextSectionHeightAfter, nextSectionHidden, offset;

				nextSectionHidden = BX(nextSection.id + '-hidden');
				nextSectionHidden.style.left = '-10000';
				nextSectionHidden.style.position = 'absolute';
				this.orderBlockNode.appendChild(nextSectionHidden);
				nextSectionHeightBefore = nextSection.offsetHeight;
				nextSectionHeightAfter = nextSectionHidden.offsetHeight + 57;
				BX(node.id + '-hidden').parentNode.appendChild(nextSectionHidden);
				nextSectionHidden.removeAttribute('style');

				diff = objHeight + nextSectionHeightAfter - objHeightOrig - nextSectionHeightBefore;

				offset = window.innerHeight - orderPos.height - diff;
				if(offset > 0)
					scrollTo = orderPos.top - offset/2;
				else {
					if(nodePos.top > windowScrollTop)
						scrollTo = nodePos.top;
					else
						scrollTo = nodePos.bottom + 6 - objHeightOrig + objHeight;

					if(scrollTo + window.innerHeight > orderPos.bottom + 25 + diff)
						scrollTo = orderPos.bottom + 25 + diff - window.innerHeight;
				}

				scrollTo -= this.isMobile ? 50 : 0;
			}

			new BX.easing({
				duration: nextSection ? 800 : 600,
				start: {height: objHeightOrig, scrollTop: windowScrollTop},
				finish: {height: objHeight, scrollTop: scrollTo},
				transition: BX.easing.makeEaseOut(BX.easing.transitions.quad),
				step: function(state) {
					node.style.height = state.height + "px";
					if(nextSection)
						window.scrollTo(0, state.scrollTop);
				},
				complete: function(){
					node.style.height = '';
				}
			}).animate();

			this.checkBlockErrors(node);
		},

		//Showing active data in certain block node
		show: function(node) {
			if(!node || !node.id || this.activeSectionId == node.id)
				return;

			this.activeSectionId = node.id;
			BX.removeClass(node, 'bx-step-error bx-step-warning');

			switch(node.id) {
				case this.authBlockNode.id:
					this.authBlockNode.style.display = '';
					BX.addClass(this.authBlockNode, 'bx-active');
					break;
				case this.basketBlockNode.id:
					this.editActiveBasketBlock(true);					
					break;
				case this.regionBlockNode.id:
					this.editActiveRegionBlock(true);
					break;
				case this.deliveryBlockNode.id:
					this.editActiveDeliveryBlock(true);
					break;
				case this.paySystemBlockNode.id:
					this.editActivePaySystemBlock(true);
					break;
				case this.pickUpBlockNode.id:
					this.editActivePickUpBlock(true);
					break;
				case this.propsBlockNode.id:
					this.editActivePropsBlock(true);
					break;
			}

			if(node.getAttribute('data-visited') === 'false') {
				this.showBlockErrors(node);
				this.notifyAboutWarnings(node);
			}

			node.setAttribute('data-visited', 'true');
			BX.addClass(node, 'bx-selected');
			BX.removeClass(node, 'bx-step-completed');
		},

		showByClick: function(event) {
			var target = event.target || event.srcElement,
				showNode = BX.findParent(target, {className: "bx-active"}),
				fadeNode = BX(this.activeSectionId),
				scrollTop = BX.GetWindowScrollPos().scrollTop;

			if(!showNode || BX.hasClass(showNode, 'bx-selected'))
				return BX.PreventDefault(event);

			this.reachGoal('edit', showNode);

			fadeNode && this.fade(fadeNode);
			this.show(showNode);

			setTimeout(BX.delegate(function() {
				if(BX.pos(showNode).top < scrollTop)
					this.animateScrollTo(showNode, 300);
			}, this), 320);

			return BX.PreventDefault(event);
		},

		//Checks each active block from top to bottom for errors (showing first block with errors or last block)
		showActualBlock: function() {
			var allSections = this.orderBlockNode.querySelectorAll('.bx-soa-section.bx-active'),
				i = 0;

			while(allSections[i]) {
				if(allSections[i].id === this.regionBlockNode.id)
					this.isValidRegionBlock();

				if(allSections[i].id === this.propsBlockNode.id)
					this.isValidPropertiesBlock();

				if(!this.checkBlockErrors(allSections[i]) || !this.checkPreload(allSections[i])) {
					if(this.activeSectionId !== allSections[i].id) {
						BX(this.activeSectionId) && this.fade(BX(this.activeSectionId));
						this.show(allSections[i]);
					}
					break;
				}

				BX.addClass(allSections[i], 'bx-step-completed');
				allSections[i].setAttribute('data-visited', 'true');
				i++;
			}
		},

		//Returns footer node with navigation buttons
		getBlockFooter: function(node) {
			var sections = this.orderBlockNode.querySelectorAll('.bx-soa-section.bx-active'),
				firstSection = sections[0],
				lastSection = sections[sections.length - 1],
				currentSection = BX.findParent(node, {className: "bx-soa-section"}),
				isLastNode = false,
				buttons = [];

			if(currentSection && currentSection.id.indexOf(firstSection.id) == '-1') {
				buttons.push(
					BX.create('A', {
						props: {
							href: 'javascript:void(0)',
							className: 'btn btn-default pull-left'
						},
						html: this.params.MESS_BACK,
						events: {
							click: BX.proxy(this.clickPrevAction, this)
						}
					})
				);
			}

			if(currentSection && currentSection.id.indexOf(lastSection.id) != '-1')
				isLastNode = true;

			if(!isLastNode) {
				buttons.push(
					BX.create('A', {
						props: {
							href: 'javascript:void(0)', 
							className: 'btn btn-buy pull-right'
						},
						html: '<span>' + this.params.MESS_FURTHER + '</span>',
						events: {
							click: BX.proxy(this.clickNextAction, this)
						}
					})
				);
			}

			node.appendChild(
				BX.create('DIV', {
					props: {className: 'bx-soa-more'},
					children: buttons
				})
			);
		},

		getNewContainer: function() {
			return BX.create('DIV', {props: {className: 'bx-soa-section-content'}});
		},

		//Showing/hiding order save buttons
		switchOrderSaveButtons: function(state) {
			var orderSaveNode = this.orderSaveBlockNode,
				totalButton = this.totalBlockNode.querySelector('.bx-soa-cart-total-button-container'),
				mobileButton = this.mobileTotalBlockNode.querySelector('.bx-soa-cart-total-button-container'),
				lastState = this.orderSaveBlockNode.style.display == '';

			if(lastState != state) {
				if(state) {
					orderSaveNode.style.opacity = 0;
					orderSaveNode.style.display = '';
					if(totalButton) {
						totalButton.style.opacity = 0;
						totalButton.style.display = '';
					}
					if(mobileButton) {
						mobileButton.style.opacity = 0;
						mobileButton.style.display = '';
					}

					new BX.easing({
						duration: 500,
						start: {opacity: 0},
						finish: {opacity: 100},
						transition: BX.easing.transitions.linear,
						step: function(state) {
							orderSaveNode.style.opacity = state.opacity / 100;
							if(totalButton)
								totalButton.style.opacity = state.opacity / 100;
							if(mobileButton)
								mobileButton.style.opacity = state.opacity / 100;
						},
						complete: function() {
							orderSaveNode.removeAttribute('style');
							totalButton && totalButton.removeAttribute('style');
							mobileButton && mobileButton.removeAttribute('style');
						}
					}).animate();
				} else {
					orderSaveNode.style.display = 'none';
					if(totalButton)
						totalButton.setAttribute('style', 'display: none !important');
					if(mobileButton)
						mobileButton.setAttribute('style', 'display: none !important');
				}
			}
		},

		//Returns true if current section or next sections had already visited
		shouldBeSectionVisible: function(sections, currentPosition) {
			var state = false, editStepNode;

			if(!sections || !sections.length)
				return state;

			for(; currentPosition < sections.length; currentPosition++) {
				if(sections[currentPosition].getAttribute('data-visited') == 'true') {
					state = true;
					break;
				}

				if(!this.firstLoad) {
					editStepNode = sections[currentPosition].querySelector('.bx-soa-section-edit');
					if(editStepNode && editStepNode.style.display !== 'none') {
						state = true;
						break;
					}
				}
			}

			return state;
		},

		//Showing/hiding blocks content if user authorized/unauthorized
		changeVisibleContent: function() {
			var sections = this.orderBlockNode.querySelectorAll('.bx-soa-section[data-visited]'),
				i, state;

			var orderDataLoaded = !!this.result.IS_AUTHORIZED && this.params.USE_PRELOAD === 'Y' && this.result.LAST_ORDER_DATA.FAIL !== true,
				skipFlag = true;

			for(i = 0; i < sections.length; i++) {
				state = this.firstLoad && orderDataLoaded;
				state = state || this.shouldBeSectionVisible(sections, i);

				this.changeVisibleSection(sections[i], state);

				if(this.firstLoad && skipFlag) {
					if(state && sections[i + 1] && this.checkBlockErrors(sections[i]) && ((orderDataLoaded && this.checkPreload(sections[i])) || (!orderDataLoaded && this.shouldSkipSection(sections[i])))) {
						this.fade(sections[i]);
						this.markSectionAsCompleted(sections[i]);
						this.show(sections[i + 1]);
					} else {
						skipFlag = false;
					}
				}
			}

			if((!this.result.IS_AUTHORIZED || typeof this.result.LAST_ORDER_DATA.FAIL !== 'undefined') && this.params.SHOW_ORDER_BUTTON === 'final_step') {
				this.switchOrderSaveButtons(this.shouldBeSectionVisible(sections, sections.length - 1));
			}
		},

		changeVisibleSection: function(section, state) {
			var titleNode, content, editStep;

			if(section.id !== this.basketBlockNode.id) {
				content = section.querySelector('.bx-soa-section-content');
				if(content)
					content.style.display = state ? '' : 'none';
			}

			editStep = section.querySelector('.bx-soa-section-edit');
			if(editStep)
				editStep.style.display = state ? '' : 'none';

			titleNode = section.querySelector('.bx-soa-section-title-container');
			if(titleNode && !state)
				BX.unbindAll(titleNode);
		},

		clearHiddenBlocks: function() {
			BX.remove(BX.lastChild(this.authHiddenBlockNode));
			BX.remove(BX.lastChild(this.basketHiddenBlockNode));
			BX.remove(BX.lastChild(this.regionHiddenBlockNode));
			BX.remove(BX.lastChild(this.paySystemHiddenBlockNode));
			BX.remove(BX.lastChild(this.deliveryHiddenBlockNode));
			BX.remove(BX.lastChild(this.pickUpHiddenBlockNode));
			BX.remove(BX.lastChild(this.propsHiddenBlockNode));
		},

		//Edit order block nodes with this.result/this.params data
		editOrder: function() {
			if(!this.orderBlockNode || !this.result)
				return;

			if(this.result.DELIVERY.length > 0) {
				BX.addClass(this.deliveryBlockNode, 'bx-active');
				this.deliveryBlockNode.removeAttribute('style');
			} else {
				BX.removeClass(this.deliveryBlockNode, 'bx-active');
				this.deliveryBlockNode.style.display = 'none';
			}

			this.orderSaveBlockNode.style.display = this.result.SHOW_AUTH ? 'none' : '';
			this.mobileTotalBlockNode.style.display = this.result.SHOW_AUTH ? 'none' : '';

			this.checkPickUpShow();

			var sections = this.orderBlockNode.querySelectorAll('.bx-soa-section.bx-active'), i;
			for(i in sections) {
				if(sections.hasOwnProperty(i)) {
					this.editSection(sections[i]);
				}
			}

			this.editTotalBlock();
			
			this.showErrors(this.result.ERROR, false);
			this.showWarnings();
		},

		//Edit certain block node
		editSection: function(section) {
			if(!section || !section.id)
				return;

			if(this.result.SHOW_AUTH && section.id != this.authBlockNode.id && section.id != this.basketBlockNode.id)
				section.style.display = 'none';
			else if(section.id != this.pickUpBlockNode.id)
				section.style.display = '';

			var active = section.id == this.activeSectionId,
				titleNode = section.querySelector('.bx-soa-section-title-container'),
				editButton, errorContainer;

			BX.unbindAll(titleNode);
			if(this.result.SHOW_AUTH) {
				BX.bind(titleNode, 'click', BX.delegate(function() {
					this.animateScrollTo(this.authBlockNode);
					this.addAnimationEffect(this.authBlockNode, 'bx-step-good');
				}, this));
			} else {
				BX.bind(titleNode, 'click', BX.proxy(this.showByClick, this));
				editButton = titleNode.querySelector('.bx-soa-section-edit');
				editButton && BX.bind(editButton, 'click', BX.proxy(this.showByClick, this));
			}

			errorContainer = section.querySelector('.alert.alert-error');
			this.hasErrorSection[section.id] = errorContainer && errorContainer.style.display != 'none';

			switch(section.id) {
				case this.authBlockNode.id:
					this.editAuthBlock();
					break;
				case this.basketBlockNode.id:
					this.editBasketBlock(active);
					break;
				case this.regionBlockNode.id:
					this.editRegionBlock(active);
					break;
				case this.paySystemBlockNode.id:
					this.editPaySystemBlock(active);
					break;
				case this.deliveryBlockNode.id:
					this.editDeliveryBlock(active);
					break;
				case this.pickUpBlockNode.id:
					this.editPickUpBlock(active);
					break;
				case this.propsBlockNode.id:
					this.editPropsBlock(active);
					break;
			}

			if(active)
				section.setAttribute('data-visited', 'true');
		},

		editAuthBlock: function() {
			if(!this.authBlockNode)
				return;

			var authContent = this.authBlockNode.querySelector('.bx-soa-section-content'),
				regContent, okMessageNode;

			if(BX.hasClass(authContent, 'reg')) {
				regContent = authContent;
				authContent = BX.firstChild(this.authHiddenBlockNode);
			} else
				regContent = BX.firstChild(this.authHiddenBlockNode);

			BX.cleanNode(authContent);
			BX.cleanNode(regContent);

			if(this.result.SHOW_AUTH) {
				this.getErrorContainer(authContent);
				this.editAuthorizeForm(authContent);
				this.editSocialContent(authContent);
				this.getAuthReference(authContent);

				this.getErrorContainer(regContent);
				this.editRegistrationForm(regContent);
				this.getAuthReference(regContent);
			} else {
				BX.onCustomEvent('OnBasketChange');
				this.closeAuthBlock();
			}

			if(this.result.OK_MESSAGE && this.result.OK_MESSAGE.length) {
				this.toggleAuthForm({target: this.authBlockNode.querySelector('input[type=submit]')});
				okMessageNode = BX.create('DIV', {
					props: {className: 'alert alert-success'},
					text: this.result.OK_MESSAGE.join()
				});
				this.result.OK_MESSAGE = '';
				BX.prepend(okMessageNode, this.authBlockNode.querySelector('.bx-soa-section-content'));
			}
		},

		editAuthorizeForm: function(authContent) {
			var login, password, remember, button, authFormNode;

			login = this.createAuthFormInputContainer(
				BX.message('STOF_LOGIN'),
				BX.create('INPUT', {
					attrs: {'data-next': 'USER_PASSWORD'},
					props: {
						className: 'form-control',
						name: 'USER_LOGIN',
						type: 'text',
						value: this.result.AUTH.USER_LOGIN,
						maxlength: "30"
					},
					events: {keypress: BX.proxy(this.checkKeyPress, this)}
				})
			);
			password = this.createAuthFormInputContainer(
				BX.message('STOF_PASSWORD'),
				BX.create('INPUT', {
					attrs: {'data-send': true},
					props: {
						className: 'form-control',
						name: 'USER_PASSWORD',
						type: 'password',
						value: '',
						maxlength: "30"
					},
					events: {keypress: BX.proxy(this.checkKeyPress, this)}
				})
			);
			remember = BX.create('DIV', {
				props: {className: 'form-group'},
				children: [
					BX.create('DIV', {
						props: {className: 'checkbox'},
						children: [
							BX.create('LABEL', {								
								children: [
									BX.create('INPUT', {
										props: {
											type: 'checkbox',
											name: 'USER_REMEMBER',
											value: 'Y'
										}
									}),
									BX.create('SPAN', {
										props: {
											className: 'check-cont'
										},
										children: [
											BX.create('SPAN', {
												props: {
													className: 'check'
												},
												children: [
													BX.create('I', {
														props: {
															className: 'icon-ok-b'
														}
													})
												]
											})
										]
									}),
									BX.create('SPAN', {props: {className: 'check-title'}, text: BX.message('STOF_REMEMBER')})
								]
							})
						]
					})
				]
			});
			button = BX.create('DIV', {
				props: {className: 'form-group'},
				children: [
					BX.create('INPUT', {
						props: {
							id: 'do_authorize',
							type: 'hidden',
							name: 'do_authorize',
							value: 'N'
						}
					}),
					BX.create('BUTTON', {
						props: {
							type: 'submit',
							className: 'btn btn-buy',
							value: BX.message('STOF_ENTER')
						},
						html: '<span>' + BX.message('STOF_ENTER') + '</span>',
						events: {
							click: BX.delegate(function(e) {
								BX('do_authorize').value = 'Y';
								this.sendRequest('showAuthForm');
								return BX.PreventDefault(e);
							}, this)
						}
					})
				]
			});
			authFormNode = BX.create('DIV', {
				props: {className: 'bx-authform'},
				children: [
					BX.create('DIV', {props: {className: 'h2'}, text: BX.message('STOF_AUTH_REQUEST')}),
					login,
					password,
					remember,
					button,
					BX.create('DIV', {
						props: {className: 'form-group'},
						children: [
							BX.create('A', {
								attrs: {
									className: 'btn btn-default',
									href: this.params.PATH_TO_AUTH + '?forgot_password=yes&back_url=' + encodeURIComponent(document.location.href),
									'role': 'button'
								},
								text: BX.message('STOF_FORGET_PASSWORD')
							})
						]
					})
				]
			});

			authContent.appendChild(authFormNode);
		},

		createAuthFormInputContainer: function(labelText, inputNode, required) {
			var labelHtml = '';
			
			labelHtml += labelText;

			if(required)
				labelHtml += '<span class="bx-soa-starrequired">*</span>';

			return BX.create('DIV', {
				props: {className: 'form-group'},
				children: [
					BX.create('DIV', {props: {className: 'bx-soa-label'}, html: labelHtml}),
					inputNode
				]
			});
		},

		activatePhoneAuth: function() {
			if(!this.result.SMS_AUTH)
				return;

			new BX.PhoneAuth({
				containerId: 'bx_register_resend',
				errorContainerId: 'bx_register_error',
				interval: 60,
				data: {
					signedData: this.result.SMS_AUTH.SIGNED_DATA
				},
				onError: function(response) {
					var errorNode = BX('bx_register_error');
					BX.cleanNode(errorNode);
					for(var i = 0; i < response.errors.length; i++) {
						BX.append(BX.create('SPAN', {
							props: {
								className: 'alert alert-error'
							},
							html: BX.util.htmlspecialchars(response.errors[i].message)
						}), errorNode);
					}
					BX.style(errorNode, 'display', '');
				}
			});
		},

		editRegistrationForm: function(authContent) {
			if(!this.result.AUTH)
				return;

			var authFormNodes = [];
			var showSmsConfirm = this.result.SMS_AUTH && this.result.SMS_AUTH.TYPE === 'OK';

			if(showSmsConfirm) {
				authFormNodes.push(BX.create('DIV', {
					props: {className: 'alert alert-success'},
					text: BX.message('STOF_REG_SMS_REQUEST')
				}));
				authFormNodes.push(BX.create('INPUT', {
					props: {
						type: 'hidden',
						name: 'SIGNED_DATA',
						value: this.result.SMS_AUTH.SIGNED_DATA || ''
					}
				}));
				authFormNodes.push(BX.create('DIV', {
					props: {id: 'bx_register_error'},
					style: {display: 'none'}
				}));
				authFormNodes.push(BX.create('DIV', {
					props: {id: 'bx_register_resend'}
				}));
				authFormNodes.push(this.createAuthFormInputContainer(
					BX.message('STOF_SMS_CODE'),
					BX.create('INPUT', {
						attrs: {'data-send': true},
						props: {
							className: 'form-control',
							name: 'SMS_CODE',
							type: 'text',
							size: 40,
							value: ''
						},
						events: {keypress: BX.proxy(this.checkKeyPress, this)}
					}),
					true
				));
				authFormNodes.push(BX.create('DIV', {
					props: {className: 'form-group'},
					children: [
						BX.create('BUTTON', {
							props: {
								type: 'submit',
								className: 'btn btn-buy',
								value: BX.message('STOF_SEND')
							},
							html: '<span>' + BX.message('STOF_SEND') + '</span>',
							events: {
								click: BX.delegate(function(e) {
									this.sendRequest('confirmSmsCode');
									return BX.PreventDefault(e);
								}, this)
							}
						})
					]
				}));
			} else {
				authFormNodes.push(BX.create('DIV', {
					props: {className: 'h2'},
					text: BX.message('STOF_REG_REQUEST')
				}));
				authFormNodes.push(this.createAuthFormInputContainer(
					BX.message('STOF_NAME'),
					BX.create('INPUT', {
						attrs: {'data-next': 'NEW_LAST_NAME'},
						props: {
							className: 'form-control',
							name: 'NEW_NAME',
							type: 'text',
							size: 40,
							value: this.result.AUTH.NEW_NAME || ''
						},
						events: {keypress: BX.proxy(this.checkKeyPress, this)}
					}),
					true
				));
				authFormNodes.push(this.createAuthFormInputContainer(
					BX.message('STOF_LASTNAME'),
					BX.create('INPUT', {
						attrs: {'data-next': 'NEW_EMAIL'},
						props: {
							className: 'form-control',
							name: 'NEW_LAST_NAME',
							type: 'text',
							size: 40,
							value: this.result.AUTH.NEW_LAST_NAME || ''
						},
						events: {keypress: BX.proxy(this.checkKeyPress, this)}
					}),
					true
				));
				authFormNodes.push(this.createAuthFormInputContainer(
					BX.message('STOF_EMAIL'),
					BX.create('INPUT', {
						attrs: {'data-next': 'PHONE_NUMBER'},
						props: {
							className: 'form-control',
							name: 'NEW_EMAIL',
							type: 'text',
							size: 40,
							value: this.result.AUTH.NEW_EMAIL || ''
						},
						events: {keypress: BX.proxy(this.checkKeyPress, this)}
					}),
					this.result.AUTH.new_user_email_required == 'Y'
				));

				if(this.result.AUTH.new_user_phone_auth === 'Y') {
					authFormNodes.push(this.createAuthFormInputContainer(
						BX.message('STOF_PHONE'),
						BX.create('INPUT', {
							attrs: {'data-next': 'captcha_word'},
							props: {
								className: 'form-control',
								name: 'PHONE_NUMBER',
								type: 'text',
								size: 40,
								value: this.result.AUTH.PHONE_NUMBER || ''
							},
							events: {keypress: BX.proxy(this.checkKeyPress, this)}
						}),
						this.result.AUTH.new_user_phone_required === 'Y'
					));
				}

				if(this.authGenerateUser) {
					authFormNodes.push(
						BX.create('DIV', {
							props: {className: 'form-group'},
							children: [
								BX.create('DIV', {
									props: {className: 'radio'},
									children: [
										BX.create('LABEL', {
											props: {for: 'NEW_GENERATE_N'},
											children: [
												BX.create('INPUT', {
													attrs: {checked: !this.authGenerateUser},
													props: {
														id: 'NEW_GENERATE_N',
														type: 'radio',
														name: 'NEW_GENERATE',
														value: 'N'
													}
												}),
												BX.create('SPAN', {
													props: {
														className: 'check-cont'
													},
													children: [
														BX.create('SPAN', {
															props: {
																className: 'check'
															},
															children: [
																BX.create('I', {
																	props: {
																		className: 'icon-ok-b'
																	}
																})
															]
														})
													]
												}),
												BX.create('SPAN', {props: {className: 'check-title'}, text: BX.message('STOF_MY_PASSWORD')})
											],
											events: {
												change: BX.delegate(function(){
													var generated = this.authBlockNode.querySelector('.generated');
													generated.style.display = '';
													this.authGenerateUser = false;
												}, this)
											}
										})
									]
								}),
								BX.create('DIV', {
									props: {className: 'radio'},
									children: [
										BX.create('LABEL', {
											props: {for: 'NEW_GENERATE_Y'},
											children: [
												BX.create('INPUT', {
													attrs: {checked: this.authGenerateUser},
													props: {
														id: 'NEW_GENERATE_Y',
														type: 'radio',
														name: 'NEW_GENERATE',
														value: 'Y'
													}
												}),
												BX.create('SPAN', {
													props: {
														className: 'check-cont'
													},
													children: [
														BX.create('SPAN', {
															props: {
																className: 'check'
															},
															children: [
																BX.create('I', {
																	props: {
																		className: 'icon-ok-b'
																	}
																})
															]
														})
													]
												}),
												BX.create('SPAN', {props: {className: 'check-title'}, text: BX.message('STOF_SYS_PASSWORD')})
											],
											events: {
												change: BX.delegate(function(){
													var generated = this.authBlockNode.querySelector('.generated');
													generated.style.display = 'none';
													this.authGenerateUser = true;
												}, this)
											}
										})
									]
								})
							]
						})
					);
				}

				authFormNodes.push(
					BX.create('DIV', {
						props: {className: 'generated'},
						style: {display: this.authGenerateUser ? 'none' : ''},
						children: [
							this.createAuthFormInputContainer(
								BX.message('STOF_LOGIN'),
								BX.create('INPUT', {
									props: {
										className: 'form-control',
										name: 'NEW_LOGIN',
										type: 'text',
										size: 30,
										value: this.result.AUTH.NEW_LOGIN || ''
									},
									events: {
										keypress: BX.proxy(this.checkKeyPress, this)
									}
								}),
								true
							),
							this.createAuthFormInputContainer(
								BX.message('STOF_PASSWORD'),
								BX.create('INPUT', {
									props: {
										className: 'form-control',
										name: 'NEW_PASSWORD',
										type: 'password',
										size: 30
									},
									events: {
										keypress: BX.proxy(this.checkKeyPress, this)
									}
								}),
								true
							),
							this.createAuthFormInputContainer(
								BX.message('STOF_RE_PASSWORD'),
								BX.create('INPUT', {
									props: {
										className: 'form-control',
										name: 'NEW_PASSWORD_CONFIRM',
										type: 'password',
										size: 30
									},
									events: {
										keypress: BX.proxy(this.checkKeyPress, this)
									}
								}),
								true
							)
						]
					})
				);

				if(this.result.AUTH.captcha_registration == 'Y') {
					authFormNodes.push(BX.create('DIV', {
						props: {className: 'form-group captcha'},
						children: [
							BX.create('DIV', {
								props: {className: 'bx-soa-label'},
								html: BX.message('CAPTCHA_REGF_PROMT') + ' <span class="bx-soa-starrequired">*</span>'
							}),
							BX.create('DIV', {
								props: {className: 'pic'},
								children: [
									BX.create('IMG', {
										props: {
											src: '/bitrix/tools/captcha.php?captcha_sid=' + this.result.AUTH.capCode,
											width: 100,
											height: 36,
											alt: ''
										}
									})
								]
							}),
							BX.create('INPUT', {
								attrs: {'data-send': true},
								props: {
									className: 'form-control',
									name: 'captcha_word',
									type: 'text',
									size: '30',
									maxlength: '50',
									value: ''
								},
								events: {keypress: BX.proxy(this.checkKeyPress, this)}
							}),
							BX.create('INPUT', {
								props: {
									name: 'captcha_sid',
									type: 'hidden',
									value: this.result.AUTH.capCode || ''
								}
							})
						]
					}));
				}
				authFormNodes.push(
					BX.create('DIV', {
						props: {className: 'form-group'},
						children: [
							BX.create('INPUT', {
								props: {
									id: 'do_register',
									name: 'do_register',
									type: 'hidden',
									value: 'N'
								}
							}),
							BX.create('BUTTON', {
								props: {
									type: 'submit',
									className: 'btn btn-buy',
									value: BX.message('STOF_REGISTER')
								},
								html: '<span>' + BX.message('STOF_REGISTER') + '</span>',
								events: {
									click: BX.delegate(function(e){
										BX('do_register').value = 'Y';
										this.sendRequest('showAuthForm');
										return BX.PreventDefault(e);
									}, this)
								}
							})
						]
					}),
					BX.create('DIV', {
						props: {className: 'form-group'},
						children: [
							BX.create('A', {
								attrs: {
									className: 'btn btn-default',
									href: 'javascript:void(0)',
									'role': 'button'
								},
								text: BX.message('STOF_DO_AUTHORIZE'),
								events: {
									click: BX.delegate(function(e){
										this.toggleAuthForm(e);
										return BX.PreventDefault(e);
									}, this)
								}
							})
						]
					})
				);
			}

			authContent.appendChild(				
				BX.create('DIV', {props: {className: 'bx-authform'}, children: authFormNodes})
			);
			
			if(showSmsConfirm) {
				this.activatePhoneAuth();
			}
		},

		editSocialContent: function(authContent) {
			if(!BX('bx-soa-soc-auth-services'))
				return;
			
			if(this.socServiceHiddenNode === false) {
				var socServiceHiddenNode = BX('bx-soa-soc-auth-services').querySelector('.bx-authform-social');

				if(BX.type.isDomNode(socServiceHiddenNode)) {
					this.socServiceHiddenNode = socServiceHiddenNode.innerHTML;
					BX.remove(socServiceHiddenNode);
				}
			}

			if(this.socServiceHiddenNode) {
				authContent.appendChild(BX.create('DIV', {
					props: {className: 'bx-authform-social'},
					html: '<div class="h2">' + BX.message('SOA_DO_SOC_SERV') + '</div>' + this.socServiceHiddenNode
				}));
			}

			if(this.result.AUTH.new_user_registration === 'Y') {
				authContent.appendChild(BX.create('DIV', {
					props: {className: 'bx-soa-reg-block'},
					children: [
						BX.create('P', {html: this.params.MESS_REGISTRATION_REFERENCE}),
						BX.create('A', {
							props: {className: 'btn btn-buy'},
							html: '<span>' + BX.message('STOF_DO_REGISTER') + '</span>',
							events: {
								click: BX.delegate(function(e) {
									this.toggleAuthForm(e);
									return BX.PreventDefault(e);
								}, this)
							}
						})
					]
				}));
			}
		},

		getAuthReference: function(authContent) {
			authContent.appendChild(
				BX.create('DIV', {
					props: {className: 'bx-soa-reference'},
					children: [
						this.params.MESS_AUTH_REFERENCE_1,
						BX.create('BR'),
						this.params.MESS_AUTH_REFERENCE_2,
						BX.create('BR'),
						this.params.MESS_AUTH_REFERENCE_3
					]
				})
			);
		},

		toggleAuthForm: function(event) {
			if(!event)
				return;

			var target = event.target || event.srcElement,
				section = BX.findParent(target, {className: 'bx-soa-section'}),
				container = BX.findParent(target, {className: 'bx-soa-section-content'}),
				insertContainer = BX.firstChild(this.authHiddenBlockNode);

			new BX.easing({
				duration: 100,
				start: {opacity: 100},
				finish: {opacity: 0},
				transition: BX.easing.makeEaseOut(BX.easing.transitions.quad),
				step: function(state) {
					container.style.opacity = state.opacity / 100;
				}
			}).animate();

			this.authHiddenBlockNode.appendChild(container);
			BX.cleanNode(section);
			section.appendChild(
				BX.create('DIV', {
					props: {className: 'bx-soa-section-title-container'},
					children: [
						BX.create('DIV', {
							props: {className: 'bx-soa-section-title'},
							children: [
								BX.create('SPAN', {
									props: {className: 'bx-soa-section-title-icon'},
									children: [
										BX.create('I', {
											props: {
												className: 'icon-login'
											}
										}),
										BX.create('I', {
											props: {
												className: 'icon-ok-circle'
											}
										}),
										BX.create('I', {
											props: {
												className: 'icon-danger'
											}
										}),
										BX.create('I', {
											props: {
												className: 'icon-exclamation-circle'
											}
										})
									]
								}),
								BX.create('SPAN', {
									props: {className: 'bx-soa-section-title-val'},
									html: BX.hasClass(insertContainer, 'reg') ? this.params.MESS_REG_BLOCK_NAME : this.params.MESS_AUTH_BLOCK_NAME
								})
							]
						})
					]
				})
			);
			insertContainer.style.opacity = 0;
			section.appendChild(insertContainer);

			setTimeout(function(){
				new BX.easing({
					duration: 100,
					start: {opacity: 0},
					finish: {opacity: 100},
					transition: BX.easing.makeEaseOut(BX.easing.transitions.quart),
					step: function(state) {
						insertContainer.style.opacity = state.opacity / 100;
					},
					complete: function() {
						insertContainer.style.height = '';
						insertContainer.style.opacity = '';
					}
				}).animate();
			}, 110);

			this.animateScrollTo(section);
		},
			
		editBasketBlock: function(active) {
			if(!this.basketBlockNode || !this.basketHiddenBlockNode || !this.result.GRID)
				return;

			BX.remove(BX.lastChild(this.basketBlockNode));
			BX.remove(BX.lastChild(this.basketHiddenBlockNode));

			this.editActiveBasketBlock(active);
			this.editFadeBasketBlock(active);

			this.initialized.basket = true;
		},

		editActiveBasketBlock: function(activeNodeMode) {
			var node = !!activeNodeMode ? this.basketBlockNode : this.basketHiddenBlockNode,
				basketContent, basketTable, basketFooter;

			if(this.initialized.basket) {
				this.basketHiddenBlockNode.appendChild(BX.lastChild(node));
				node.appendChild(BX.firstChild(this.basketHiddenBlockNode));
			} else {
				basketContent = node.querySelector('.bx-soa-section-content');
				basketTable = BX.create('DIV', {props: {className: 'bx-soa-item-table'}});

				if(!basketContent) {
					basketContent = this.getNewContainer();
					node.appendChild(basketContent);
				} else {
					BX.cleanNode(basketContent);
				}

				this.editBasketItems(basketTable, true);

				basketContent.appendChild(
					BX.create('DIV', {
						props: {className: 'bx-soa-table-fade'},
						children: [
							BX.create('DIV', {
								style: {overflowX: 'auto', overflowY: 'hidden'},
								children: [basketTable]
							})
						]
					})
				);

				basketFooter = BX.create('DIV', {props: {className: 'bx-soa-item-footer'}});
				basketContent.appendChild(basketFooter);

				if(this.params.SHOW_COUPONS_BASKET === 'Y') {
					this.editCoupons(basketFooter);
				}

				this.getBlockFooter(basketFooter);

				BX.bind(
					basketContent.querySelector('.bx-soa-table-fade').firstChild,
					'scroll',
					BX.proxy(this.basketBlockScrollCheckEvent, this)
				);
			}
		},

		editFadeBasketBlock: function(activeNodeMode) {
			var node = !!activeNodeMode ? this.basketHiddenBlockNode : this.basketBlockNode,
				newContent, basketTable, basketFooter;

			if(this.initialized.basket) {
				this.basketHiddenBlockNode.appendChild(node.querySelector('.bx-soa-section-content'));
				this.basketBlockNode.appendChild(BX.firstChild(this.basketHiddenBlockNode));
			} else {
				newContent = this.getNewContainer();
				basketTable = BX.create('DIV', {props: {className: 'bx-soa-item-table'}});

				this.editBasketItems(basketTable, false);

				newContent.appendChild(
					BX.create('DIV', {
						props: {className: 'bx-soa-table-fade'},
						children: [
							BX.create('DIV', {
								style: {overflowX: 'auto', overflowY: 'hidden'},
								children: [basketTable]
							})
						]
					})
				);
				
				basketFooter = BX.create('DIV', {props: {className: 'bx-soa-item-footer'}});

				if(this.params.SHOW_COUPONS_BASKET === 'Y') {
					this.editCouponsFade(basketFooter);
				}

				newContent.appendChild(basketFooter);

				node.appendChild(newContent);
				this.basketBlockScrollCheck();

				BX.bind(
					this.basketBlockNode.querySelector('.bx-soa-table-fade').firstChild,
					'scroll',
					BX.proxy(this.basketBlockScrollCheckEvent, this)
				);
			}
		},

		editBasketItems: function(basketItemsNode, active) {
			if(!this.result.GRID.ROWS)
				return;

			var index = 0, i;

			if(this.params.SHOW_BASKET_HEADERS === 'Y') {
				this.editBasketItemsHeader(basketItemsNode);
			}

			for(i in this.result.GRID.ROWS) {
				if(this.result.GRID.ROWS.hasOwnProperty(i)) {
					this.createBasketItem(basketItemsNode, this.result.GRID.ROWS[i], index++, !!active);
				}
			}
		},

		editBasketItemsHeader: function(basketItemsNode) {
			if(!basketItemsNode)
				return;

			var headers = [
					BX.create('DIV', {
						props: {className: 'bx-soa-item-td bx-soa-item-item'},
						text: BX.message('SOA_SUM_NAME')						
					})
				],
				toRight = false, column, basketColumnIndex = 0, i;

			for(i = 0; i < this.result.GRID.HEADERS.length; i++) {
				column = this.result.GRID.HEADERS[i];

				if(column.id === 'NAME' || column.id === 'PREVIEW_PICTURE' || column.id === 'PROPS' || column.id === 'NOTES' || column.id == 'PROPERTY_ARTNUMBER_VALUE' || column.id == 'PROPERTY_OBJECT_VALUE' || column.id == 'PROPERTY_OLD_PRICE_VALUE')
					continue;

				if(column.id === 'DETAIL_PICTURE' && !this.options.showPreviewPicInBasket)
					continue;

				headers.push(					
					BX.create('DIV', {
						props: {className: 'bx-soa-item-td'},
						text: column.name
					})
				);
						
				++basketColumnIndex;
				if(basketColumnIndex == 4 && this.result.GRID.HEADERS[i + 1]) {
					headers.push(BX.create('DIV', {props: {className: 'bx-soa-item-nth-4p1'}}));
					basketColumnIndex = 0;
				}
			}

			basketItemsNode.appendChild(
				BX.create('DIV', {
					props: {className: 'hidden-xs hidden-sm bx-soa-item-tr'},
					children: headers
				})
			);
		},

		createBasketItem: function(basketItemsNode, item, index, active) {
			var mainColumns = [],
				otherColumns = [],
				hiddenColumns = [],
				currentColumn, basketColumnIndex = 0,
				i, tr, cols;

			if(this.options.showPreviewPicInBasket || this.options.showDetailPicInBasket)
				mainColumns.push(this.createBasketItemImg(item.data));

			mainColumns.push(this.createBasketItemContent(item.data));

			for(i = 0; i < this.result.GRID.HEADERS.length; i++) {
				currentColumn = this.result.GRID.HEADERS[i];

				if(currentColumn.id === 'NAME' || currentColumn.id === 'PREVIEW_PICTURE' || currentColumn.id === 'PROPS' || currentColumn.id === 'NOTES' || currentColumn.id == 'PROPERTY_ARTNUMBER_VALUE' || currentColumn.id == 'PROPERTY_OBJECT_VALUE' || currentColumn.id == 'PROPERTY_OLD_PRICE_VALUE')
					continue;

				if(currentColumn.id === 'DETAIL_PICTURE' && !this.options.showPreviewPicInBasket)
					continue;

				otherColumns.push(this.createBasketItemColumn(currentColumn, item, active));

				++basketColumnIndex;
				if(basketColumnIndex == 4 && this.result.GRID.HEADERS[i + 1]) {
					otherColumns.push(BX.create('DIV', {props: {className: 'bx-soa-item-nth-4p1'}}));
					basketColumnIndex = 0;
				}
			}

			if(active) {
				for(i = 0; i < this.result.GRID.HEADERS_HIDDEN.length; i++) {
					tr = this.createBasketItemHiddenColumn(this.result.GRID.HEADERS_HIDDEN[i], item);
					if(BX.type.isArray(tr))
						hiddenColumns = hiddenColumns.concat(tr);
					else if(tr)
						hiddenColumns.push(tr);
				}
			}

			cols = [
				BX.create('DIV', {
					props: {className: 'bx-soa-item-td bx-soa-item-item'},					
					children: mainColumns
				})
			].concat(otherColumns);

			basketItemsNode.appendChild(
				BX.create('DIV', {					
					props: {className: 'bx-soa-item-tr'},
					attrs: {'data-entity': 'row'},
					children: cols
				})
			);
					
			if(hiddenColumns.length) {
				basketItemsNode.appendChild(
					BX.create('DIV', {
						props: {className: 'hidden-xs hidden-sm bx-soa-item-tr bx-soa-item-info-container'},
						children: [
							BX.create('DIV', {
								props: {className: 'bx-soa-item-td'},
								children: [
									BX.create('A', {
										props: {href: 'javascript:void(0)', className: 'bx-soa-info-shower'},
										html: this.params.MESS_ADDITIONAL_PROPS,
										events: {
											click: BX.proxy(this.showAdditionalProperties, this)
										}
									}),
									BX.create('DIV', {
										props: {className: 'bx-soa-item-info-block'},
										children: [
											BX.create('DIV', {
												props: {className: 'bx-soa-info-block'},
												children: hiddenColumns
											})
										]
									})
								]
							})
						]
					})
				);
			}
		},

		showAdditionalProperties: function(event) {
			var target = event.target || event.srcElement,
				infoContainer = target.nextSibling,
				parentContainer = BX.findParent(target, {className: 'bx-soa-item-tr bx-soa-item-info-container'}),
				parentHeight = parentContainer.offsetHeight;

			if(BX.hasClass(infoContainer, 'bx-active')) {
				new BX.easing({
					duration: 300,
					start: {opacity: 100, height: parentHeight},
					finish: {opacity: 0, height: 35},
					transition: BX.easing.makeEaseOut(BX.easing.transitions.quad),
					step: function(state) {
						infoContainer.style.opacity = state.opacity / 100;
						infoContainer.style.height = state.height + 'px';
						parentContainer.style.height = state.height + 'px';
					},
					complete: function() {
						BX.removeClass(infoContainer, 'bx-active');
						infoContainer.removeAttribute("style");
						parentContainer.removeAttribute("style");
					}
				}).animate();
			} else {
				infoContainer.style.opacity = 0;
				BX.addClass(infoContainer, 'bx-active');
				var height = infoContainer.offsetHeight + parentHeight;
				BX.removeClass(infoContainer, 'bx-active');
				
				new BX.easing({
					duration: 300,
					start: {opacity: 0, height: parentHeight},
					finish: {opacity: 100, height: height},
					transition: BX.easing.makeEaseOut(BX.easing.transitions.quad),
					step: function(state) {
						infoContainer.style.opacity = state.opacity / 100;
						infoContainer.style.height = state.height + 'px';
						parentContainer.style.height = state.height + 'px';
					},
					complete: function() {
						BX.addClass(infoContainer, 'bx-active');
						infoContainer.removeAttribute("style");
					}
				}).animate();
			}

			return BX.PreventDefault(event);
		},

		createBasketItemImg: function(data) {
			if(!data)
				return;

			var logoNode, logotype;

			logoNode = BX.create('DIV', {props: {className: 'bx-soa-item-image'}});

			if(data.PREVIEW_PICTURE_SRC && data.PREVIEW_PICTURE_SRC.length)
				logotype = this.getImageSources(data, 'PREVIEW_PICTURE');
			else if(data.DETAIL_PICTURE_SRC && data.DETAIL_PICTURE_SRC.length)
				logotype = this.getImageSources(data, 'DETAIL_PICTURE');

			if(logotype && logotype.src_2x) {
				logoNode.setAttribute('style',
					'background-image: url("' + logotype.src_1x + '");' +
					'background-image: -webkit-image-set(url("' + logotype.src_1x + '") 1x, url("' + logotype.src_2x + '") 2x)'
				);
			} else {
				logotype = logotype && logotype.src_1x || this.defaultBasketItemLogo;
				logoNode.setAttribute('style', 'background-image: url("' + logotype + '");');
			}
			
			return BX.create('DIV', {
				props: {className: 'bx-soa-item-image-container'},
				children: [logoNode]
			});
		},

		createBasketItemContent: function(data) {
			var itemNode = BX.create('DIV', {props: {className: 'bx-soa-item-content'}}),
				column,
				itemName = data.NAME || '',
				titleHtml = this.htmlspecialcharsEx(itemName),
				props = data.PROPS || [],
				propsNodes = [];

			for(i = 0; i < this.result.GRID.HEADERS.length; i++) {
				column = this.result.GRID.HEADERS[i];
				if(column.id == 'PROPERTY_ARTNUMBER_VALUE') {
					itemNode.appendChild(BX.create('DIV', {
						props: {className: 'bx-soa-item-article'},
						html: column.name + ': ' + (data.PROPERTY_ARTNUMBER_VALUE && data.PROPERTY_ARTNUMBER_VALUE.length ? data.PROPERTY_ARTNUMBER_VALUE : '-')
					}));
				}
			}

			if(this.params.HIDE_DETAIL_PAGE_URL !== 'Y' && data.DETAIL_PAGE_URL && data.DETAIL_PAGE_URL.length) {
				titleHtml = '<a href="' + data.DETAIL_PAGE_URL + '">' + titleHtml + '</a>';
			}

			itemNode.appendChild(BX.create('DIV', {
				props: {className: 'bx-soa-item-title'},
				html: titleHtml
			}));

			if(this.options.showPropsInBasket && props.length) {
				for(var i in props) {
					if(props.hasOwnProperty(i)) {
						var code = props[i].CODE || '',
							name = props[i].NAME || '',
							value = props[i].VALUE || '';

						if(code != 'ARTNUMBER') {
							itemNode.appendChild(BX.create('DIV', {
								props: {className: 'bx-soa-item-prop'},
								html: name + ': ' + value
							}));
						}
					}
				}
			}

			return itemNode;
		},

		createBasketItemColumn: function(column, allData, active) {
			if(!column || !allData)
				return;

			var data = allData.columns[column.id] ? allData.columns : allData.data,
				textNode = BX.create('DIV', {props: {className: 'hidden-xs hidden-sm bx-soa-item-td'}}),
				logotype = this.getImageSources(allData.data, 'DETAIL_PICTURE'),
				img;
			
			if(column.id === 'PRICE_FORMATED') {
				textNode.innerHTML = data.PRICE_FORMATED;
				if(parseFloat(data.DISCOUNT_PRICE) > 0) {
					textNode.appendChild(BX.create('DIV', {
						props: {className: 'bx-soa-item-old-price'},
						html: data.BASE_PRICE_FORMATED
					}));
				}

				if(this.options.showPriceNotesInBasket && active) {
					textNode.appendChild(BX.create('DIV', {
						props: {className: 'bx-soa-item-type-price'},
						text: data.NOTES
					}));
				}
			} else if(column.id === 'SUM') {
				BX.removeClass(textNode, 'hidden-xs hidden-sm');
				textNode.innerHTML = data.SUM;
				if(parseFloat(data.DISCOUNT_PRICE) > 0) {
					textNode.appendChild(BX.create('DIV', {
						props: {className: 'bx-soa-item-old-price'},
						html: data.SUM_BASE_FORMATED
					}));
				}
			} else if(column.id === 'DISCOUNT') {
				BX.addClass(textNode, 'bx-soa-item-discount');
				textNode.innerHTML = data.DISCOUNT_PRICE_PERCENT_FORMATED;
			} else if(column.id === 'DETAIL_PICTURE') {
				img = BX.create('IMG', {
					props: {
						className: 'bx-soa-item-image-popup',
						src: logotype && logotype.src_1x || this.defaultBasketItemLogo
					}
				});
				
				if(logotype && logotype.src_1x && logotype.src_orig) {
					BX.bind(img, 'click', BX.delegate(function(e) {
						this.popupShow(e, logotype.src_orig);
					}, this));
				}

				textNode.appendChild(img);
			} else if(BX.util.in_array(column.id, ["QUANTITY", "WEIGHT_FORMATED", "DISCOUNT_PRICE_PERCENT_FORMATED"])) {
				if(column.id == 'DISCOUNT_PRICE_PERCENT_FORMATED')
					BX.addClass(textNode, 'bx-soa-item-discount-percent');
				if(column.id == 'QUANTITY') {
					BX.removeClass(textNode, 'hidden-xs hidden-sm');
					BX.addClass(textNode, 'bx-soa-item-quantity');
				}
				textNode.innerHTML = data[column.id];
			} else {
				var columnData = data[column.id],
					val = [];				
				if(BX.type.isArray(columnData)) {
					for(var i in columnData) {
						if(columnData.hasOwnProperty(i)) {
							if(columnData[i].type == 'image') {
								val.push(this.getImageContainer(columnData[i].value, columnData[i].source));
							} else if(columnData[i].type == 'linked') {
								textNode.appendChild(BX.create('DIV', {html: columnData[i].value_format}));
							} else if(columnData[i].value) {
								textNode.appendChild(BX.create('DIV', {html: columnData[i].value}));
							}
						}
					}

					if(val.length) {
						textNode.appendChild(
							BX.create('UL', {
								props: {className: 'bx-soa-item-image-list'},
								children: val
							})
						);
					}
				} else if(columnData) {
					textNode.appendChild(BX.create('DIV', {html: BX.util.htmlspecialchars(columnData)}));
				}
			}

			return textNode;
		},

		createBasketItemHiddenColumn: function(column, allData) {
			if(!column || !allData)
				return;

			var data = allData.columns[column.id] ? allData.columns : allData.data,
				textNode = BX.create('DIV', {props: {className: 'bx-soa-info-text'}}),
				logotype = this.getImageSources(allData.data, 'DETAIL_PICTURE'),
				img, i;

			if(column.id === 'PROPS') {
				var propsNodes = [], props = allData.data.PROPS;
				if(props && props.length) {
					for(i in props) {
						if(props.hasOwnProperty(i)) {
							var name = props[i].NAME || '',
								value = props[i].VALUE || '';

							if(value.length == 0)
								continue;

							propsNodes.push(
								BX.create('DIV', {
									props: {className: 'bx-soa-info-line'},
									children: [
										BX.create('DIV', {props: {className: 'bx-soa-info-title'}, text: name + ':'}),
										BX.create('DIV', {props: {className: 'bx-soa-info-text'}, html: BX.util.htmlspecialchars(value)})
									]
								})
							);
						}
					}

					return propsNodes;
				} else {
					return;
				}
			} else if(column.id === 'PRICE_FORMATED') {
				textNode.innerHTML = data.PRICE_FORMATED;
				if(parseFloat(data.DISCOUNT_PRICE) > 0) {
					textNode.appendChild(BX.create('DIV', {
						props: {className: 'bx-soa-item-old-price'},
						html: data.BASE_PRICE_FORMATED
					}));
				}
			} else if(column.id === 'SUM') {
				textNode.innerHTML = data.SUM;
			} else if(column.id === 'DISCOUNT') {
				textNode.appendChild(BX.create('DIV', {
					props: {className: 'bx-soa-item-discount'},
					text: data.DISCOUNT_PRICE_PERCENT_FORMATED
				}));
			} else if(column.id === 'DETAIL_PICTURE' || column.id === 'PREVIEW_PICTURE') {
				img = BX.create('IMG', {
					props: {
						className: 'bx-soa-item-image-popup',
						src: logotype && logotype.src_1x || this.defaultBasketItemLogo
					}
				});
				
				if(logotype && logotype.src_1x && logotype.src_orig) {
					BX.bind(img, 'click', BX.delegate(function(e) {
						this.popupShow(e, logotype.src_orig);
					}, this));
				}

				textNode.appendChild(img);
			} else if(BX.util.in_array(column.id, ["QUANTITY", "WEIGHT_FORMATED", "DISCOUNT_PRICE_PERCENT_FORMATED"])) {
				if(column.id == 'DISCOUNT_PRICE_PERCENT_FORMATED')
					BX.addClass(textNode, 'bx-soa-item-discount-percent');
				textNode.innerHTML = data[column.id];
			} else {
				var columnData = data[column.id], val = [];
				if(BX.type.isArray(columnData)) {
					for(i in columnData) {
						if(columnData.hasOwnProperty(i)) {
							if(columnData[i].type == 'image') {
								val.push(this.getImageContainer(columnData[i].value, columnData[i].source));
							} else if(columnData[i].type == 'linked') {
								textNode.appendChild(BX.create('DIV', {html: columnData[i].value_format}));
							} else if(columnData[i].value) {
								textNode.appendChild(BX.create('DIV', {html: columnData[i].value}));
							} else {
								return;
							}
						}
					}

					if(val.length) {
						textNode.appendChild(
							BX.create('UL', {
								props: {className: 'bx-soa-item-image-list'},
								children: val
							})
						);
					}
				} else if(columnData) {
					textNode.appendChild(BX.create('DIV', {html: BX.util.htmlspecialchars(columnData)}));
				} else {
					return;
				}
			}

			return BX.create('DIV', {
				props: {className: 'bx-soa-info-line'},
				children: [
					BX.create('DIV', {
						props: {className: 'bx-soa-info-title'},
						text: column.name + ':'
					}),
					textNode
				]
			});
		},

		popupShow: function(e, url, source) {
			if(this.popup)
				this.popup.destroy();

			var that = this;
			this.popup = new BX.PopupWindow('bx-soa-image-popup', null, {
				autoHide: true,
				offsetTop: 0,
				offsetLeft: 0,
				closeIcon: {top: '-12px', right: '-12px'},
				closeByEsc: true,
				className: 'bx-soa-image-popup-window',				
				events: {
					onPopupShow: function() {
						BX.create("IMG", {
							props: {src: source || url},
							events: {
								load: function() {
									var content = BX('bx-soa-image-popup-content');
									if(content) {
										var windowSize = BX.GetWindowInnerSize(),
											ratio = this.isMobile ? 0.5 : 0.9,
											contentHeight, contentWidth;

										BX.cleanNode(content);
										content.appendChild(this);

										contentHeight = content.offsetHeight;
										contentWidth = content.offsetWidth;

										if(contentHeight > windowSize.innerHeight * ratio) {
											content.style.height = windowSize.innerHeight * ratio + 'px';
											content.style.width = contentWidth * (windowSize.innerHeight * ratio / contentHeight) + 'px';
											contentHeight = content.offsetHeight;
											contentWidth = content.offsetWidth;
										}

										if(contentWidth > windowSize.innerWidth * ratio) {
											content.style.width = windowSize.innerWidth * ratio + 'px';
											content.style.height = contentHeight * (windowSize.innerWidth * ratio / contentWidth) + 'px';
										}

										content.style.height = content.offsetHeight + 'px';
										content.style.width = content.offsetWidth + 'px';

										that.popup.adjustPosition();
									}
								}
							}
						});
					},
					onPopupClose: function() {
						this.destroy();
					}
				},
				content: BX.create('DIV', {
					props: {id: 'bx-soa-image-popup-content'},
					children: [BX.create('IMG', {props: {src: this.templateFolder + "/images/loader.gif"}})]
				})
			});
			this.popup.show();
		},

		getImageContainer: function(link, source) {
			return BX.create('LI', {
				props: {className: 'bx-soa-item-image-item'},
				children: [
					BX.create('IMG', {
						attrs: {'src': link}
					})
				],
				events: {
					click: BX.delegate(function(e){this.popupShow(e, link, source)}, this)
				}
			});
		},

		editCoupons: function(basketItemsNode) {
			var couponsList = this.getCouponsList(true),				
				couponsInput = BX.create('DIV', {
					props: {className: 'bx-soa-coupon-input'},
					children: [
						BX.create('INPUT', {
							props: {
								id: 'coupon',
								className: 'form-control bx-ios-fix',
								type: 'text'
							},
							attrs: {
								'placeholder': this.params.MESS_USE_COUPON
							},
							events: {
								change: BX.delegate(function(){
									var newCoupon = BX('coupon');
									if(newCoupon && newCoupon.value) {
										this.sendRequest('enterCoupon', newCoupon.value);
									}
								}, this)
							}
						}),
						BX.create('A', {
							props: {
								className: 'btn btn-buy',
								href: 'javascript:void(0)'
							},
							attrs: {
								'role': 'button'
							},
							children: [
								BX.create('I', {
									props: {
										className: 'icon-arrow-right'
									}
								})
							],
							events: {
								click: BX.delegate(function(){
									var newCoupon = BX('coupon');
									if(newCoupon && newCoupon.value) {
										this.sendRequest('enterCoupon', newCoupon.value);
									}
								}, this)
							}
						})
					]
				});

			basketItemsNode.appendChild(
				BX.create('DIV', {
					props: {className: 'bx-soa-coupon'},
					children: [
						couponsInput,
						BX.create('DIV', {props: {className: 'bx-soa-coupon-items'}, children: couponsList})
					]
				})
			);
		},

		editCouponsFade: function(basketItemsNode) {
			if(this.result.COUPON_LIST.length < 1)
				return;

			var couponsList = this.getCouponsList(false),
				couponsLabel, couponsBlock;

			if(couponsList.length) {
				couponsLabel = this.getCouponsLabel(false);
				couponsBlock = BX.create('DIV', {
					props: {className: 'bx-soa-coupon-items'},
					children: [couponsLabel].concat(couponsList)
				});
				
				basketItemsNode.appendChild(
					BX.create('DIV', {
						props: {className: 'bx-soa-coupon bx-soa-coupon-fixed'},
						children: [couponsBlock]
					})
				);
			}
		},

		getCouponsList: function(active) {
			var couponsList = [], i;

			for(i = 0; i < this.result.COUPON_LIST.length; i++) {
				if(active || (!active && this.result.COUPON_LIST[i].JS_STATUS == 'APPLIED')) {
					couponsList.push(this.getCouponNode({
						text: this.result.COUPON_LIST[i].COUPON,
						desc: this.result.COUPON_LIST[i].JS_CHECK_CODE,
						status: this.result.COUPON_LIST[i].JS_STATUS
					}, active));
				}
			}

			return couponsList;
		},

		getCouponNode: function(coupon, active) {
			var couponName = BX.util.htmlspecialchars(coupon.text) || '',
				couponDesc = coupon.desc && coupon.desc.length
					? coupon.desc.charAt(0).toUpperCase() + coupon.desc.slice(1)
					: BX.message('SOA_NOT_FOUND'),
				couponStatus = coupon.status || 'BAD',
				couponItem;

			switch(couponStatus.toUpperCase()) {
				case 'ENTERED':
					couponItem = 'disabled';					
					break;
				case 'BAD':
					couponItem = 'bad';
					break;
				default:
					couponItem = 'good';
			}

			return BX.create('DIV', {
				attrs: {
					className: 'bx-soa-coupon-item',
					'data-coupon': couponName
				},
				children: active ? [				
					BX.create('SPAN', {
						props: {
							className: 'bx-soa-coupon-item-note ' + couponItem
						},
						html: couponName + ' ' + couponDesc
					}),
					BX.create('SPAN', {
						props: {className: 'bx-soa-coupon-item-remove-container'},
						children: [
							BX.create('SPAN', {
								props: {className: 'bx-soa-coupon-item-remove'},
								events: {
									click: BX.delegate(function(e){
										var target = e.target || e.srcElement,
											coupon = BX.findParent(target, {className: 'bx-soa-coupon-item'});

										if(coupon && coupon.getAttribute('data-coupon')) {
											this.sendRequest('removeCoupon', coupon.getAttribute('data-coupon'))
										}
									}, this)
								}
							})
						]
					})
				] : [couponName]
			});
		},

		getCouponsLabel: function(active) {
			return BX.create('DIV', {
				props: {className: 'bx-soa-coupon-label'},
				children: active
					? [BX.create('LABEL', {attr: {'for': 'coupon'}, html: this.params.MESS_USE_COUPON + ':'})]
					: [this.params.MESS_COUPON + ':']
			});
		},

		addCoupon: function(coupon) {
			var couponListNodes = this.orderBlockNode.querySelectorAll('.bx-soa-coupon:not(.bx-soa-coupon-fixed) .bx-soa-coupon-items'),
				couponInput = BX('coupon');

			for(var i = 0; i < couponListNodes.length; i++) {
				if(couponListNodes[i].querySelector('[data-coupon="' + BX.util.htmlspecialchars(coupon) + '"]'))
					break;

				couponListNodes[i].appendChild(this.getCouponNode({text: coupon}, true));
			}

			couponInput && (couponInput.value = '');
		},

		removeCoupon: function(coupon) {
			var couponNodes = this.orderBlockNode.querySelectorAll('[data-coupon="' + BX.util.htmlspecialchars(coupon) + '"]'), i;

			for(i in couponNodes) {
				if(couponNodes.hasOwnProperty(i)) {
					BX.remove(couponNodes[i]);
				}
			}
		},

		editRegionBlock: function(active) {
			if(!this.regionBlockNode || !this.regionHiddenBlockNode || !this.result.PERSON_TYPE)
				return;

			if(active) {
				this.editActiveRegionBlock(true);
				!this.regionBlockNotEmpty && this.editFadeRegionBlock();
			} else {
				this.editFadeRegionBlock();
			}

			this.initialized.region = true;
		},

		editActiveRegionBlock: function(activeNodeMode) {
			var node = activeNodeMode ? this.regionBlockNode : this.regionHiddenBlockNode,
				regionContent, regionNode, regionFooter;

			if(this.initialized.region) {
				BX.remove(BX.lastChild(node));
				node.appendChild(BX.firstChild(this.regionHiddenBlockNode));
			} else {
				regionContent = node.querySelector('.bx-soa-section-content');
				if(!regionContent) {
					regionContent = this.getNewContainer();
					node.appendChild(regionContent);
				} else {
					BX.cleanNode(regionContent);
				}

				this.getErrorContainer(regionContent);

				regionNode = BX.create('DIV', {props: {className: 'bx_soa_location'}});

				this.getPersonTypeControl(regionNode);

				this.getProfilesControl(regionNode);

				this.getDeliveryLocationInput(regionNode);

				if(!this.result.SHOW_AUTH) {
					if(this.regionBlockNotEmpty) {
						BX.addClass(this.regionBlockNode, 'bx-active');
						this.regionBlockNode.style.display = '';
					} else {
						BX.removeClass(this.regionBlockNode, 'bx-active');
						this.regionBlockNode.style.display = 'none';

						if(!this.result.IS_AUTHORIZED || typeof this.result.LAST_ORDER_DATA.FAIL !== 'undefined')
							this.initFirstSection();
					}
				}

				regionContent.appendChild(regionNode);

				regionFooter = BX.create('DIV', {props: {className: 'bx-soa-item-footer'}});
				regionContent.appendChild(regionFooter);

				this.getBlockFooter(regionFooter);
			}
		},

		editFadeRegionBlock: function() {
			var regionContent = this.regionBlockNode.querySelector('.bx-soa-section-content'), newContent;

			if(this.initialized.region) {
				this.regionHiddenBlockNode.appendChild(regionContent);
			} else {
				this.editActiveRegionBlock(false);
				BX.remove(BX.lastChild(this.regionBlockNode));
			}

			newContent = this.getNewContainer();
			this.regionBlockNode.appendChild(newContent);
			this.editFadeRegionContent(newContent);
		},

		editFadeRegionContent: function(node) {
			if(!node || !this.locationsInitialized)
				return;

			var selectedPersonType = this.getSelectedPersonType(),
				errorNode = this.regionHiddenBlockNode.querySelector('.alert.alert-error'),
				addedHtml = '', props = [], locationProperty,
				input, zipValue = '', zipProperty,
				fadeParamName, i, k, locationString, validRegionErrors;

			BX.cleanNode(node);

			if(errorNode)
				node.appendChild(errorNode.cloneNode(true));

			if(selectedPersonType && selectedPersonType.NAME && this.result.PERSON_TYPE.length > 1) {
				addedHtml += '<div class="form-group text"><div class="bx-soa-label">' + this.params.MESS_PERSON_TYPE + '</div>';
				addedHtml += '<div>' + BX.util.htmlspecialchars(selectedPersonType.NAME) + '</div></div>';
			}

			if(selectedPersonType) {
				fadeParamName = 'PROPS_FADE_LIST_' + selectedPersonType.ID;
				props = this.params[fadeParamName] || [];
			}

			for(i in this.result.ORDER_PROP.properties) {
				if(this.result.ORDER_PROP.properties.hasOwnProperty(i)) {
					if(this.result.ORDER_PROP.properties[i].IS_LOCATION == 'Y' && this.result.ORDER_PROP.properties[i].ID == this.deliveryLocationInfo.loc) {
						locationProperty = this.result.ORDER_PROP.properties[i];
					} else if(this.result.ORDER_PROP.properties[i].IS_ZIP == 'Y' && this.result.ORDER_PROP.properties[i].ID == this.deliveryLocationInfo.zip) {
						zipProperty = this.result.ORDER_PROP.properties[i];
						for(k = 0; k < props.length; k++) {
							if(props[k] == zipProperty.ID) {
								input = BX('zipProperty');
								zipValue = input && input.value && input.value.length ? input.value : BX.message('SOA_NOT_SPECIFIED');
								break;
							}
						}
					}
				}
			}

			locationString = this.getLocationString(this.regionHiddenBlockNode);
			if(locationProperty && locationString.length) {
				addedHtml += '<div class="form-group text"><div class="bx-soa-label">' + BX.util.htmlspecialchars(locationProperty.NAME) + '</div>';
				addedHtml += '<div>' + BX.util.htmlspecialchars(locationString) + '</div></div>';
			}

			if(zipProperty && zipValue.length) {
				addedHtml += '<div class="form-group text"><div class="bx-soa-label">' + BX.util.htmlspecialchars(zipProperty.NAME) + '</div>';
				addedHtml += '<div>' + BX.util.htmlspecialchars(zipValue) + '</div></div>';
			}

			node.innerHTML += addedHtml;

			if(this.regionBlockNode.getAttribute('data-visited') == 'true') {
				validRegionErrors = this.isValidRegionBlock();

				if(validRegionErrors.length) {
					BX.addClass(this.regionBlockNode, 'bx-step-error');
					this.showError(this.regionBlockNode, validRegionErrors);
				} else {
					BX.removeClass(this.regionBlockNode, 'bx-step-error');
				}
			}

			BX.bind(node.querySelector('.alert.alert-error'), 'click', BX.proxy(this.showByClick, this));
			BX.bind(node.querySelector('.alert.alert-warning'), 'click', BX.proxy(this.showByClick, this));
		},

		getSelectedPersonType: function() {
			var personTypeInput, currentPersonType, personTypeId, i,
				personTypeLength = this.result.PERSON_TYPE.length;

			if(personTypeLength == 1) {
				personTypeInput = this.regionBlockNode.querySelector('input[type=hidden][name=PERSON_TYPE]');
				if(!personTypeInput)
					personTypeInput = this.regionHiddenBlockNode.querySelector('input[type=hidden][name=PERSON_TYPE]');
			} else if(personTypeLength == 2) {
				personTypeInput = this.regionBlockNode.querySelector('input[type=radio][name=PERSON_TYPE]:checked');
				if(!personTypeInput)
					personTypeInput = this.regionHiddenBlockNode.querySelector('input[type=radio][name=PERSON_TYPE]:checked');
			} else {
				personTypeInput = this.regionBlockNode.querySelector('select[name=PERSON_TYPE] > option:checked');
				if(!personTypeInput)
					personTypeInput = this.regionHiddenBlockNode.querySelector('select[name=PERSON_TYPE] > option:checked');
			}

			if(personTypeInput) {
				personTypeId = personTypeInput.value;

				for(i in this.result.PERSON_TYPE) {
					if(this.result.PERSON_TYPE[i].ID == personTypeId) {
						currentPersonType = this.result.PERSON_TYPE[i];
						break;
					}
				}
			}

			return currentPersonType;
		},

		getDeliveryLocationInput: function(node) {
			var currentProperty, locationId, altId, location, k, altProperty,
				labelHtml, currentLocation, insertedLoc,
				labelTextHtml, label, input, altNode;

			for(k in this.result.ORDER_PROP.properties) {
				if(this.result.ORDER_PROP.properties.hasOwnProperty(k)) {
					currentProperty = this.result.ORDER_PROP.properties[k];
					if(currentProperty.IS_LOCATION == 'Y') {
						locationId = currentProperty.ID;
						altId = parseInt(currentProperty.INPUT_FIELD_LOCATION);
						break;
					}
				}
			}

			location = this.locations[locationId];
			if(location && location[0] && location[0].output) {
				this.regionBlockNotEmpty = true;

				labelHtml = '<div class="bx-soa-label">'					
					+ BX.util.htmlspecialchars(currentProperty.NAME)
					+ (currentProperty.REQUIRED == 'Y' ? '<span class="bx-soa-starrequired">*</span> ' : '')
					+ (currentProperty.DESCRIPTION.length ? ' <small>(' + BX.util.htmlspecialchars(currentProperty.DESCRIPTION) + ')</small>' : '')
					+ '</div>';
				
				currentLocation = location[0].output;
				insertedLoc = BX.create('DIV', {
					attrs: {'data-property-id-row': locationId},
					props: {className: 'form-group bx-soa-location-input-container'},
					style: {visibility: 'hidden'},
					html:  labelHtml + currentLocation.HTML
				});
				node.appendChild(insertedLoc);
				node.appendChild(BX.create('INPUT', {
					props: {
						type: 'hidden',
						name: 'RECENT_DELIVERY_VALUE',
						value: location[0].lastValue
					}
				}));

				for(k in currentLocation.SCRIPT)
					if(currentLocation.SCRIPT.hasOwnProperty(k))
						BX.evalGlobal(currentLocation.SCRIPT[k].JS);
			}

			if(location && location[0] && location[0].showAlt && altId > 0) {
				for(k in this.result.ORDER_PROP.properties) {
					if(parseInt(this.result.ORDER_PROP.properties[k].ID) == altId) {
						altProperty = this.result.ORDER_PROP.properties[k];
						break;
					}
				}
			}

			if(altProperty) {
				altNode = BX.create('DIV', {
					attrs: {'data-property-id-row': altProperty.ID},
					props: {className: "form-group bx-soa-location-input-container"}
				});

				labelTextHtml = BX.util.htmlspecialchars(altProperty.NAME);
				labelTextHtml += altProperty.REQUIRED == 'Y' ? '<span class="bx-soa-starrequired">*</span> ' : '';
				
				label = BX.create('DIV', {					
					props: {className: 'bx-soa-label'},
					html: labelTextHtml
				});
					
				input = BX.create('INPUT', {
					props: {
						id: 'altProperty',
						type: 'text',
						placeholder: altProperty.DESCRIPTION,
						autocomplete: 'city',
						className: 'form-control bx-soa-customer-input bx-ios-fix',
						name: 'ORDER_PROP_' + altProperty.ID,
						value: altProperty.VALUE
					}
				});

				altNode.appendChild(label);
				altNode.appendChild(input);
				node.appendChild(altNode);

				this.bindValidation(altProperty.ID, altNode);
			}

			this.getZipLocationInput(node);

			if(location && location[0]) {
				node.appendChild(
					BX.create('DIV', {
						props: {className: 'bx-soa-reference'},
						html: this.params.MESS_REGION_REFERENCE
					})
				);
			}
		},

		getLocationString: function(node) {
			if(!node)
				return '';

			var locationInputNode = node.querySelector('.bx-ui-sls-route'),
				locationString = '',
				locationSteps, i, altLoc;

			if(locationInputNode && locationInputNode.value && locationInputNode.value.length) {
				locationString = locationInputNode.value;
			} else {
				locationSteps = node.querySelectorAll('.bx-ui-combobox-fake.bx-combobox-fake-as-input');
				for(i = locationSteps.length; i--;) {
					if(locationSteps[i].innerHTML.indexOf('...') >= 0)
						continue;

					if(locationSteps[i].innerHTML.indexOf('---') >= 0) {
						altLoc = BX('altProperty');
						if(altLoc && altLoc.value.length)
							locationString += altLoc.value;

						continue;
					}

					if(locationString.length)
						locationString += ', ';

					locationString += locationSteps[i].innerHTML;
				}

				if(locationString.length == 0)
					locationString = BX.message('SOA_NOT_SPECIFIED');
			}

			return locationString;
		},

		getZipLocationInput: function(node) {
			var zipProperty, i, propsItemNode, labelTextHtml, label, input;

			for(i in this.result.ORDER_PROP.properties) {
				if(this.result.ORDER_PROP.properties.hasOwnProperty(i) && this.result.ORDER_PROP.properties[i].IS_ZIP == 'Y') {
					zipProperty = this.result.ORDER_PROP.properties[i];
					break;
				}
			}

			if(zipProperty) {
				this.regionBlockNotEmpty = true;

				propsItemNode = BX.create('DIV', {props: {className: "form-group bx-soa-location-input-container"}});
				propsItemNode.setAttribute('data-property-id-row', zipProperty.ID);

				labelTextHtml = BX.util.htmlspecialchars(zipProperty.NAME);
				labelTextHtml += zipProperty.REQUIRED == 'Y' ? '<span class="bx-soa-starrequired">*</span> ' : '';
				
				label = BX.create('DIV', {					
					props: {className: 'bx-soa-label'},
					html: labelTextHtml
				});
				input = BX.create('INPUT', {
					props: {
						id: 'zipProperty',
						type: 'text',
						placeholder: zipProperty.DESCRIPTION,
						autocomplete: 'zip',
						className: 'form-control bx-soa-customer-input bx-ios-fix',
						name: 'ORDER_PROP_' + zipProperty.ID,
						value: zipProperty.VALUE
					}
				});

				propsItemNode.appendChild(label);
				propsItemNode.appendChild(input);
				node.appendChild(propsItemNode);
				node.appendChild(
					BX.create('input', {
						props: {
							id: 'ZIP_PROPERTY_CHANGED',
							name: 'ZIP_PROPERTY_CHANGED',
							type: 'hidden',
							value: this.result.ZIP_PROPERTY_CHANGED || 'N'
						}
					})
				);

				this.bindValidation(zipProperty.ID, propsItemNode);
			}
		},

		getPersonTypeSortedArray: function(objPersonType) {
			var personTypes = [], k;

			for(k in objPersonType) {
				if(objPersonType.hasOwnProperty(k)) {
					personTypes.push(objPersonType[k]);
				}
			}

			return personTypes.sort(function(a, b){return parseInt(a.SORT) - parseInt(b.SORT)});
		},

		getPersonTypeControl: function(node) {
			if(!this.result.PERSON_TYPE)
				return;

			this.result.PERSON_TYPE = this.getPersonTypeSortedArray(this.result.PERSON_TYPE);

			var personTypesCount = this.result.PERSON_TYPE.length,
				currentType, oldPersonTypeId, i,
				input, options = [], label;

			if(personTypesCount > 1) {
				input = BX.create('DIV', {
					props: {className: 'form-group'},
					children: [
						BX.create('DIV', {props: {className: 'bx-soa-label'}, html: this.params.MESS_PERSON_TYPE})
					]
				});
				node.appendChild(input);
				node = input;
			}

			if(personTypesCount > 2) {
				for(i in this.result.PERSON_TYPE) {
					if(this.result.PERSON_TYPE.hasOwnProperty(i)) {
						currentType = this.result.PERSON_TYPE[i];
						options.push(BX.create('OPTION', {
							props: {
								value: currentType.ID,
								selected: currentType.CHECKED == 'Y'
							},
							text: currentType.NAME
						}));

						if(currentType.CHECKED == 'Y')
							oldPersonTypeId = currentType.ID;
					}

				}
				node.appendChild(BX.create('SELECT', {
					props: {name: 'PERSON_TYPE', className: 'form-control'},
					children: options,
					events: {change: BX.proxy(this.sendRequest, this)}
				}));

				this.regionBlockNotEmpty = true;
			} else if(personTypesCount == 2) {
				for(i in this.result.PERSON_TYPE) {
					if(this.result.PERSON_TYPE.hasOwnProperty(i)) {
						currentType = this.result.PERSON_TYPE[i];
						label = BX.create('LABEL', {
							children: [
								BX.create('INPUT', {
									attrs: {checked: currentType.CHECKED == 'Y'},
									props: {type: 'radio', name: 'PERSON_TYPE', value: currentType.ID}
								}),
								BX.create('SPAN', {
									props: {
										className: 'check-cont'
									},
									children: [
										BX.create('SPAN', {
											props: {
												className: 'check'
											},
											children: [
												BX.create('I', {
													props: {
														className: 'icon-ok-b'
													}
												})
											]
										})
									]
								}),
								BX.create('SPAN', {props: {className: 'check-title'}, text: BX.util.htmlspecialchars(currentType.NAME)})
							],
							events: {change: BX.proxy(this.sendRequest, this)}
						});

						node.appendChild(BX.create('DIV', {props: {className: 'radio'}, children: [label]}));
						
						if(currentType.CHECKED == 'Y')
							oldPersonTypeId = currentType.ID;
					}
				}

				this.regionBlockNotEmpty = true;
			} else {
				for(i in this.result.PERSON_TYPE)
					if(this.result.PERSON_TYPE.hasOwnProperty(i))
						node.appendChild(BX.create('INPUT', {props: {type: 'hidden', name: 'PERSON_TYPE', value: this.result.PERSON_TYPE[i].ID}}));
			}

			if(oldPersonTypeId) {
				node.appendChild(
					BX.create('INPUT', {
						props: {
							type: 'hidden',
							name: 'PERSON_TYPE_OLD',
							value: oldPersonTypeId

						}
					})
				);
			}
		},

		getProfilesControl: function(node) {
			var profilesLength = BX.util.object_keys(this.result.USER_PROFILES).length,
				i, label, options = [],
				profileChangeInput, input;

			if(profilesLength) {
				if(this.params.ALLOW_USER_PROFILES === 'Y' && (profilesLength > 1 || this.params.ALLOW_NEW_PROFILE === 'Y')) {
					this.regionBlockNotEmpty = true;

					label = BX.create('DIV', {props: {className: 'bx-soa-label'}, html: this.params.MESS_SELECT_PROFILE});
					
					for(i in this.result.USER_PROFILES) {
						if(this.result.USER_PROFILES.hasOwnProperty(i)) {
							options.unshift(
								BX.create('OPTION', {
									props: {
										value: this.result.USER_PROFILES[i].ID,
										selected: this.result.USER_PROFILES[i].CHECKED === 'Y'
									},
									html: this.result.USER_PROFILES[i].NAME
								})
							);
						}
					}

					if(this.params.ALLOW_NEW_PROFILE === 'Y') {
						options.unshift(BX.create('OPTION', {props: {value: 0}, text: BX.message('SOA_PROP_NEW_PROFILE')}));
					}

					profileChangeInput = BX.create('INPUT', {
						props: {
							type: 'hidden',
							value: 'N',
							id: 'profile_change',
							name: 'profile_change'
						}
					});
					input = BX.create('SELECT', {
						props: {className: 'form-control', name: 'PROFILE_ID'},
						children: options,
						events:{
							change: BX.delegate(function(){
								BX('profile_change').value = 'Y';
								this.sendRequest();
							}, this)
						}
					});

					node.appendChild(
						BX.create('DIV', {
							props: {className: 'form-group bx-soa-location-input-container'},
							children: [label, profileChangeInput, input]
						})
					);
				} else {
					for(i in this.result.USER_PROFILES) {
						if(this.result.USER_PROFILES.hasOwnProperty(i) && this.result.USER_PROFILES[i].CHECKED === 'Y') {
							node.appendChild(
								BX.create('INPUT', {
									props: {
										name: 'PROFILE_ID',
										type: 'hidden',
										value: this.result.USER_PROFILES[i].ID}
								})
							);
						}
					}
				}
			}
		},
			
		editPaySystemBlock: function(active) {
			if(!this.paySystemBlockNode || !this.paySystemHiddenBlockNode || !this.result.PAY_SYSTEM)
				return;

			if(active)
				this.editActivePaySystemBlock(true);
			else
				this.editFadePaySystemBlock();

			this.initialized.paySystem = true;
		},

		editActivePaySystemBlock: function(activeNodeMode) {
			var node = activeNodeMode ? this.paySystemBlockNode : this.paySystemHiddenBlockNode,
				paySystemContent, paySystemNode, paySystemFooter;

			if(this.initialized.paySystem) {
				BX.remove(BX.lastChild(node));
				node.appendChild(BX.firstChild(this.paySystemHiddenBlockNode));
			} else {
				paySystemContent = node.querySelector('.bx-soa-section-content');
				if(!paySystemContent) {
					paySystemContent = this.getNewContainer();
					node.appendChild(paySystemContent);
				} else {
					BX.cleanNode(paySystemContent);
				}

				this.getErrorContainer(paySystemContent);
				paySystemNode = BX.create('DIV', {props: {className: 'bx-soa-pp'}});
				this.editPaySystemItems(paySystemNode);
				paySystemContent.appendChild(paySystemNode);
				
				paySystemFooter = BX.create('DIV', {props: {className: 'bx-soa-item-footer'}});
				paySystemContent.appendChild(paySystemFooter);

				if(this.params.SHOW_COUPONS_PAY_SYSTEM == 'Y')
					this.editCoupons(paySystemFooter);

				this.getBlockFooter(paySystemFooter);
			}
		},

		editFadePaySystemBlock: function() {
			var paySystemContent = this.paySystemBlockNode.querySelector('.bx-soa-section-content'), newContent;

			if(this.initialized.paySystem) {
				this.paySystemHiddenBlockNode.appendChild(paySystemContent);
			} else {
				this.editActivePaySystemBlock(false);
				BX.remove(BX.lastChild(this.paySystemBlockNode));
			}

			newContent = this.getNewContainer();
			this.paySystemBlockNode.appendChild(newContent);

			this.editFadePaySystemContent(newContent);

			if(this.params.SHOW_COUPONS_PAY_SYSTEM == 'Y')
				this.editCouponsFade(newContent);
		},

		editPaySystemItems: function(paySystemNode) {
			if(!this.result.PAY_SYSTEM || this.result.PAY_SYSTEM.length <= 0)
				return;

			var paySystemItemsContainer = BX.create('DIV', {props: {className: 'bx-soa-pp-companies'}}),
				paySystemItemNode, i;

			if(this.result.PAY_FROM_ACCOUNT == 'Y') {
				paySystemItemNode = this.getInnerPaySystem();
				paySystemItemsContainer.appendChild(paySystemItemNode);
			}

			for(i = 0; i < this.paySystemPagination.currentPage.length; i++) {
				paySystemItemNode = this.createPaySystemItem(this.paySystemPagination.currentPage[i]);
				paySystemItemsContainer.appendChild(paySystemItemNode);
			}

			if(this.paySystemPagination.show)
				this.showPagination('paySystem', paySystemItemsContainer);

			paySystemNode.appendChild(paySystemItemsContainer);
		},
			
		createPaySystemItem: function(item) {
			var checked = item.CHECKED == 'Y',
				logotype, logoNode,
				paySystemId = parseInt(item.ID),
				label, price, info, inject, itemNode;

			logoNode = BX.create('DIV', {props: {className: 'bx-soa-pp-company-image'}});
			logotype = this.getImageSources(item, 'PSA_LOGOTIP');
			if(logotype && logotype.src_2x) {
				logoNode.setAttribute('style',
					'background-image: url("' + logotype.src_1x + '");' +
					'background-image: -webkit-image-set(url("' + logotype.src_1x + '") 1x, url("' + logotype.src_2x + '") 2x)'
				);
			} else {
				logotype = logotype && logotype.src_1x || this.defaultPaySystemLogo;
				logoNode.setAttribute('style', 'background-image: url("' + logotype + '");');
			}
			
			label = BX.create('DIV', {
				props: {className: 'bx-soa-pp-company-graf-container'},
				children: [
					BX.create('DIV', {
						props: {className: 'bx-soa-pp-company-checkbox'},
						children: [
							BX.create('INPUT', {
								props: {
									id: 'ID_PAY_SYSTEM_ID_' + paySystemId,
									name: 'PAY_SYSTEM_ID',
									type: 'checkbox',									
									value: paySystemId,
									checked: checked
								}
							}),
							BX.create('SPAN', {
								props: {
									className: 'check'
								},
								children: [
									BX.create('I', {
										props: {
											className: 'icon-ok-b'
										}
									})
								]
							})
						]
					}),
					logoNode
				]
			});
			
			if(item.PRICE && parseFloat(item.PRICE) > 0) {
				price = BX.create('DIV', {
					props: {
						className: 'bx-soa-pp-company-cost-container'
					},
					children: [
						BX.create('DIV', {
							props: {className: 'bx-soa-pp-company-cost'},
							html: '~' + item.PRICE_FORMATTED
						})
					]
				});
			}

			info = BX.create('DIV', {props: {className: 'bx-soa-pp-company-info'}});
									
			if(this.params.SHOW_PAY_SYSTEM_LIST_NAMES == 'Y') {
				info.appendChild(BX.create('DIV', {
					props: {className: 'bx-soa-pp-company-title'},
					text: item.NAME
				}));
			}

			inject = BX.create('DIV', {props: {className: 'bx-soa-pp-company-inject' + (!checked ? ' hidden' : '')}});
			if(checked)
				inject.appendChild(BX.create('DIV', {props: {className: 'bx-soa-pp-company-desc'}}));
			info.appendChild(inject);

			if(item.DESCRIPTION && item.DESCRIPTION.length) {
				info.appendChild(BX.create('DIV', {
					props: {className: 'bx-soa-pp-company-description'},
					html: item.DESCRIPTION
				}));
			}

			itemNode = BX.create('DIV', {
				props: {className: 'bx-soa-pp-company-container'},
				children: [
					BX.create('DIV', {
						props: {
							className: 'bx-soa-pp-company' + (item.PRICE && parseFloat(item.PRICE) > 0 ? ' bx-has-price' : '') + (checked ? ' bx-selected' : '')
						},
						children: [label, info, price],
						events: {
							click: BX.proxy(this.selectPaySystem, this)
						}
					})
				]
			});
					
			return itemNode;
		},
			
		getInnerPaySystem: function() {
			if(!this.result.CURRENT_BUDGET_FORMATED || !this.result.PAY_CURRENT_ACCOUNT || !this.result.INNER_PAY_SYSTEM)
				return;

			var accountOnly = this.params.ONLY_FULL_PAY_FROM_ACCOUNT && (this.params.ONLY_FULL_PAY_FROM_ACCOUNT == 'Y'),
				isSelected = this.result.PAY_CURRENT_ACCOUNT && (this.result.PAY_CURRENT_ACCOUNT == 'Y'),
				paySystem = this.result.INNER_PAY_SYSTEM,
				logotype, logoNode,
				label, price, info, itemNode;

			logoNode = BX.create('DIV', {props: {className: 'bx-soa-pp-company-image'}});
			logotype = this.getImageSources(paySystem, 'PSA_LOGOTIP');
			if(logotype && logotype.src_2x) {
				logoNode.setAttribute('style',
					'background-image: url("' + logotype.src_1x + '");' +
					'background-image: -webkit-image-set(url("' + logotype.src_1x + '") 1x, url("' + logotype.src_2x + '") 2x)'
				);
			} else {
				logotype = logotype && logotype.src_1x || this.defaultPaySystemLogo;
				logoNode.setAttribute('style', 'background-image: url("' + logotype + '");');
			}

			label = BX.create('DIV', {
				props: {className: 'bx-soa-pp-company-graf-container'},
				children: [
					BX.create('DIV', {
						props: {className: 'bx-soa-pp-company-checkbox'},
						children: [
							BX.create('INPUT', {
								props: {
									type: 'hidden',
									name: 'PAY_CURRENT_ACCOUNT',
									value: 'N'
								}
							}),
							BX.create('INPUT', {
								props: {
									type: 'checkbox',
									name: 'PAY_CURRENT_ACCOUNT',
									value: 'Y',
									checked: isSelected
								}
							}),
							BX.create('SPAN', {
								props: {
									className: 'check'
								},
								children: [
									BX.create('I', {
										props: {
											className: 'icon-ok-b'
										}
									})
								]
							})
						]
					}),
					logoNode
				]
			});

			price = BX.create('DIV', {
				props: {
					className: 'bx-soa-pp-company-cost-container'
				},
				children: [
					BX.create('DIV', {
						props: {className: 'bx-soa-pp-company-cost'},
						html: this.result.CURRENT_BUDGET_FORMATED
					})
				]
			});
						
			info = BX.create('DIV', {props: {className: 'bx-soa-pp-company-info'}});
			
			if(this.params.SHOW_PAY_SYSTEM_LIST_NAMES == 'Y') {
				info.appendChild(BX.create('DIV', {
					props: {className: 'bx-soa-pp-company-title'},
					text: paySystem.NAME
				}));
			}

			if(paySystem.DESCRIPTION && paySystem.DESCRIPTION.length) {
				info.appendChild(BX.create('DIV', {
					props: {className: 'bx-soa-pp-company-description'},
					html: paySystem.DESCRIPTION
				}));
			}
			
			itemNode = BX.create('DIV', {
				props: {className: 'bx-soa-pp-company-container'},
				children: [
					BX.create('DIV', {
						props: {
							className: 'bx-soa-pp-company bx-soa-pp-inner-ps bx-has-price' + (isSelected ? ' bx-selected' : '')
						},
						children: [label, info, price],
						events: {
							click: BX.proxy(this.selectPaySystem, this)
						}
					})
				]
			});

			return itemNode;
		},
			
		editFadePaySystemContent: function(node) {
			var selectedPaySystem = this.getSelectedPaySystem(),
				errorNode = this.paySystemHiddenBlockNode.querySelector('div.alert.alert-error'),
				warningNode = this.paySystemHiddenBlockNode.querySelector('div.alert.alert-warning.alert-show'),
				addedHtml = '', logotype, imgSrc;

			if(errorNode)
				node.appendChild(errorNode.cloneNode(true));
			else
				this.getErrorContainer(node);

			if(warningNode && warningNode.innerHTML)
				node.appendChild(warningNode.cloneNode(true));

			if(this.isSelectedInnerPayment()) {
				logotype = this.getImageSources(this.result.INNER_PAY_SYSTEM, 'LOGOTIP');
				imgSrc = logotype && logotype.src_1x || this.defaultPaySystemLogo;

				addedHtml += '<div class="bx-soa-pp-company-selected">';
				addedHtml += '<div class="bx-soa-pp-company-selected-image"><img src="' + imgSrc + '" alt="' + this.result.INNER_PAY_SYSTEM.NAME + '"/></div>';
				addedHtml += '<div class="bx-soa-pp-company-selected-title">' + this.result.INNER_PAY_SYSTEM.NAME + '</div>';
				addedHtml += '</div>';
			}

			if(selectedPaySystem && selectedPaySystem.NAME) {
				logotype = this.getImageSources(selectedPaySystem, 'PSA_LOGOTIP');
				imgSrc = logotype && logotype.src_1x || this.defaultPaySystemLogo;

				addedHtml += '<div class="bx-soa-pp-company-selected">';
				addedHtml += '<div class="bx-soa-pp-company-selected-image"><img src="' + imgSrc + '" alt="' + BX.util.htmlspecialchars(selectedPaySystem.NAME) + '"/></div>';
				addedHtml += '<div class="bx-soa-pp-company-selected-title">' + BX.util.htmlspecialchars(selectedPaySystem.NAME) + '</div>';
				addedHtml += '</div>';
			}

			if(!addedHtml.length)
				addedHtml = '<div>' + BX.message('SOA_PS_SELECT_ERROR') + '</div>';

			node.innerHTML += addedHtml;
			
			BX.bind(node.querySelector('.alert.alert-error'), 'click', BX.proxy(this.showByClick, this));
			BX.bind(node.querySelector('.alert.alert-warning'), 'click', BX.proxy(this.showByClick, this));
		},

		getSelectedPaySystem: function() {
			var paySystemCheckbox = this.paySystemBlockNode.querySelector('input[type=checkbox][name=PAY_SYSTEM_ID]:checked'),
				currentPaySystem = null, paySystemId, i;

			if(!paySystemCheckbox)
				paySystemCheckbox = this.paySystemHiddenBlockNode.querySelector('input[type=checkbox][name=PAY_SYSTEM_ID]:checked');

			if(!paySystemCheckbox)
				paySystemCheckbox = this.paySystemHiddenBlockNode.querySelector('input[type=hidden][name=PAY_SYSTEM_ID]');

			if(paySystemCheckbox) {
				paySystemId = paySystemCheckbox.value;

				for(i = 0; i < this.result.PAY_SYSTEM.length; i++) {
					if(this.result.PAY_SYSTEM[i].ID == paySystemId) {
						currentPaySystem = this.result.PAY_SYSTEM[i];
						break;
					}
				}
			}

			return currentPaySystem;
		},

		isSelectedInnerPayment: function() {
			var innerPaySystemCheckbox = this.paySystemBlockNode.querySelector('input[type=checkbox][name=PAY_CURRENT_ACCOUNT]');

			if(!innerPaySystemCheckbox)
				innerPaySystemCheckbox = this.paySystemHiddenBlockNode.querySelector('input[type=checkbox][name=PAY_CURRENT_ACCOUNT]');

			return innerPaySystemCheckbox && innerPaySystemCheckbox.checked;
		},
			
		selectPaySystem: function(event) {
			if(!this.orderBlockNode || !event)
				return;

			var target = event.target || event.srcElement,
				innerPaySystemSection = this.paySystemBlockNode.querySelector('div.bx-soa-pp-inner-ps'),
				innerPaySystemCheckbox = this.paySystemBlockNode.querySelector('input[type=checkbox][name=PAY_CURRENT_ACCOUNT]'),
				fullPayFromInnerPaySystem = this.result.TOTAL && parseFloat(this.result.TOTAL.ORDER_TOTAL_LEFT_TO_PAY) === 0;

			var innerPsAction = BX.hasClass(target, 'bx-soa-pp-inner-ps') ? target : BX.findParent(target, {className: 'bx-soa-pp-inner-ps'}),
				actionSection = BX.hasClass(target, 'bx-soa-pp-company') ? target : BX.findParent(target, {className: 'bx-soa-pp-company'}),
				actionInput, selectedSection;
			
			if(innerPsAction) {
				if(target.nodeName == 'INPUT')
					innerPaySystemCheckbox.checked = !innerPaySystemCheckbox.checked;

				if(innerPaySystemCheckbox.checked) {
					BX.removeClass(innerPaySystemSection, 'bx-selected');
					innerPaySystemCheckbox.checked = false;
				} else {
					BX.addClass(innerPaySystemSection, 'bx-selected');
					innerPaySystemCheckbox.checked = true;
				}
			} else if(actionSection) {
				if(BX.hasClass(actionSection, 'bx-selected'))
					return BX.PreventDefault(event);

				if(innerPaySystemCheckbox && innerPaySystemCheckbox.checked && fullPayFromInnerPaySystem) {
					BX.addClass(actionSection, 'bx-selected');
					actionInput = actionSection.querySelector('input[type=checkbox]');
					actionInput.checked = true;
					BX.removeClass(innerPaySystemSection, 'bx-selected');
					innerPaySystemCheckbox.checked = false;
				} else {
					selectedSection = this.paySystemBlockNode.querySelector('.bx-soa-pp-company.bx-selected');
					BX.addClass(actionSection, 'bx-selected');
					actionInput = actionSection.querySelector('input[type=checkbox]');
					actionInput.checked = true;

					if(selectedSection) {
						BX.removeClass(selectedSection, 'bx-selected');
						selectedSection.querySelector('input[type=checkbox]').checked = false;
					}
				}
			}

			this.sendRequest();
		},
			
		editDeliveryBlock: function(active) {
			if(!this.deliveryBlockNode || !this.deliveryHiddenBlockNode || !this.result.DELIVERY)
				return;

			if(active)
				this.editActiveDeliveryBlock(true);
			else
				this.editFadeDeliveryBlock();

			this.checkPickUpShow();

			this.initialized.delivery = true;
		},

		editActiveDeliveryBlock: function(activeNodeMode) {
			var node = activeNodeMode ? this.deliveryBlockNode : this.deliveryHiddenBlockNode,
				deliveryContent, deliveryNode, deliveryFooter;

			if(this.initialized.delivery) {
				BX.remove(BX.lastChild(node));
				node.appendChild(BX.firstChild(this.deliveryHiddenBlockNode));
			} else {
				deliveryContent = node.querySelector('.bx-soa-section-content');
				if(!deliveryContent) {
					deliveryContent = this.getNewContainer();
					node.appendChild(deliveryContent);
				} else {
					BX.cleanNode(deliveryContent);
				}

				this.getErrorContainer(deliveryContent);

				deliveryNode = BX.create('DIV', {props: {className: 'bx-soa-pp'}});
				this.editDeliveryItems(deliveryNode);
				deliveryContent.appendChild(deliveryNode);
				
				deliveryFooter = BX.create('DIV', {props: {className: 'bx-soa-item-footer'}});
				deliveryContent.appendChild(deliveryFooter);

				if(this.params.SHOW_COUPONS_DELIVERY == 'Y')
					this.editCoupons(deliveryFooter);

				this.getBlockFooter(deliveryFooter);
			}
		},

		editDeliveryItems: function(deliveryNode) {
			if(!this.result.DELIVERY || this.result.DELIVERY.length <= 0)
				return;

			var deliveryItemsContainer = BX.create('DIV', {props: {className: 'bx-soa-pp-companies'}}),
				deliveryItemNode, k;

			for(k = 0; k < this.deliveryPagination.currentPage.length; k++) {
				deliveryItemNode = this.createDeliveryItem(this.deliveryPagination.currentPage[k]);
				deliveryItemsContainer.appendChild(deliveryItemNode);
			}

			if(this.deliveryPagination.show)
				this.showPagination('delivery', deliveryItemsContainer);

			deliveryNode.appendChild(deliveryItemsContainer);
		},
			
		getDeliveryPriceNodes: function(delivery) {
			var priceNodesArray;

			if(typeof delivery.DELIVERY_DISCOUNT_PRICE !== 'undefined' && parseFloat(delivery.DELIVERY_DISCOUNT_PRICE) != parseFloat(delivery.PRICE)) {
				if(parseFloat(delivery.DELIVERY_DISCOUNT_PRICE) > parseFloat(delivery.PRICE))
					priceNodesArray = [delivery.DELIVERY_DISCOUNT_PRICE_FORMATED];
				else
					priceNodesArray = [
						delivery.DELIVERY_DISCOUNT_PRICE_FORMATED,
						BX.create('SPAN', {props: {className: 'bx-price-old'}, html: delivery.PRICE_FORMATED})
					];
			} else {
				priceNodesArray = [delivery.PRICE_FORMATED];
			}

			return priceNodesArray;
		},

		getDeliveryExtraServices: function(delivery) {
			var extraServices = [],
				i, currentService, serviceNode, serviceName, input;

			for(i in delivery.EXTRA_SERVICES) {
				if(!delivery.EXTRA_SERVICES.hasOwnProperty(i))
					continue;

				currentService = delivery.EXTRA_SERVICES[i];
				
				if(!currentService.canUserEditValue)
					continue;

				if(currentService.editControl.indexOf('this.checked') == -1) {
					serviceName = BX.create('DIV', {
						props: {
							className: 'bx-soa-label'
						},
						html: BX.util.htmlspecialchars(currentService.name)
						+ (currentService.price ? ' (' + currentService.priceFormatted + ')' : '')
						+ (currentService.description && currentService.description.length
							? ' <small>(' + BX.util.htmlspecialchars(currentService.description) + ')</small>'
							: '')
					});

					serviceNode = BX.create('DIV', {
						props: {className: 'form-group bx-soa-pp-field'},
						html: currentService.editControl						
					});

					BX.prepend(serviceName, serviceNode);
					
					input = serviceNode.querySelector('input[type=text]');
					if(!input)
						input = serviceNode.querySelector('select');

					if(input)
						BX.addClass(input, 'form-control');
				} else {
					serviceNode = BX.create('DIV', {
						props: {className: 'form-group bx-soa-pp-field'},
						children: [
							BX.create('DIV', {
								props: {
									className: 'bx-soa-label'
								},
								html: BX.util.htmlspecialchars(currentService.name)
								+ (currentService.price ? ' (' + currentService.priceFormatted + ')' : '')
								+ (currentService.description && currentService.description.length
									? ' <small>(' + BX.util.htmlspecialchars(currentService.description) + ')</small>'
									: '')
							}),
							BX.create('DIV', {
								props: {className: 'checkbox'},
								children: [
									BX.create('LABEL', {										
										children: [
											currentService.editControl,
											BX.create('SPAN', {
												props: {
													className: 'check-cont'
												},
												children: [
													BX.create('SPAN', {
														props: {
															className: 'check'
														},
														children: [
															BX.create('I', {
																props: {
																	className: 'icon-ok-b'
																}
															})
														]
													})
												]
											})
										]
									})
								]
							})
						]
					});
				}

				extraServices.push(serviceNode);
			}
			
			return extraServices;
		},

		editFadeDeliveryBlock: function() {
			var deliveryContent = this.deliveryBlockNode.querySelector('.bx-soa-section-content'), newContent;

			if(this.initialized.delivery) {
				this.deliveryHiddenBlockNode.appendChild(deliveryContent);
			} else {
				this.editActiveDeliveryBlock(false);
				BX.remove(BX.lastChild(this.deliveryBlockNode));
			}

			newContent = this.getNewContainer();
			this.deliveryBlockNode.appendChild(newContent);

			this.editFadeDeliveryContent(newContent);

			if(this.params.SHOW_COUPONS_DELIVERY == 'Y')
				this.editCouponsFade(newContent);
		},
			
		createDeliveryItem: function(item) {
			var checked = item.CHECKED == 'Y',
				deliveryId = parseInt(item.ID),
				labelNodes = [
					BX.create('DIV', {
						props: {className: 'bx-soa-pp-company-checkbox'},
						children: [
							BX.create('INPUT', {
								props: {
									id: 'ID_DELIVERY_ID_' + deliveryId,
									name: 'DELIVERY_ID',
									type: 'checkbox',									
									value: deliveryId,
									checked: checked
								}
							}),
							BX.create('SPAN', {
								props: {
									className: 'check'
								},
								children: [
									BX.create('I', {
										props: {
											className: 'icon-ok-b'
										}
									})
								]
							})
						]
					})
				],
				deliveryCached = this.deliveryCachedInfo[deliveryId],
				logotype, label, price, info, inject, extraServices, extraServicesNode, itemNode, logoNode;

			logoNode = BX.create('DIV', {props: {className: 'bx-soa-pp-company-image'}});
			logotype = this.getImageSources(item, 'LOGOTIP');
			if(logotype && logotype.src_2x) {
				logoNode.setAttribute('style',
					'background-image: url("' + logotype.src_1x + '");' +
					'background-image: -webkit-image-set(url("' + logotype.src_1x + '") 1x, url("' + logotype.src_2x + '") 2x)'
				);
			} else {
				logotype = logotype && logotype.src_1x || this.defaultDeliveryLogo;
				logoNode.setAttribute('style', 'background-image: url("' + logotype + '");');
			}
			labelNodes.push(logoNode);
			
			label = BX.create('DIV', {
				props: {className: 'bx-soa-pp-company-graf-container'},				
				children: labelNodes
			});

			price = BX.create('DIV', {props: {className: 'bx-soa-pp-company-cost-container'}});
			if(item.PRICE >= 0) {
				price.appendChild(BX.create('DIV', {
					props: {className: 'bx-soa-pp-company-cost'},
					children: this.getDeliveryPriceNodes(item)
				}));
			} else if(deliveryCached && deliveryCached.PRICE >= 0) {
				price.appendChild(BX.create('DIV', {
					props: {className: 'bx-soa-pp-company-cost'},
					children: this.getDeliveryPriceNodes(deliveryCached)
				}));
			}

			info = BX.create('DIV', {props: {className: 'bx-soa-pp-company-info'}});
			
			if(this.params.SHOW_DELIVERY_LIST_NAMES == 'Y') {
				info.appendChild(BX.create('DIV', {
					props: {className: 'bx-soa-pp-company-title'},
					text: this.params.SHOW_DELIVERY_PARENT_NAMES != 'N' ? item.NAME : item.OWN_NAME
				}));
			}

			if(item.PERIOD_TEXT && item.PERIOD_TEXT.length) {
				info.appendChild(BX.create('DIV', {
					props: {className: 'bx-soa-pp-company-period'},
					html: item.PERIOD_TEXT
				}));
			} else if(deliveryCached && deliveryCached.PERIOD_TEXT && deliveryCached.PERIOD_TEXT.length) {
				info.appendChild(BX.create('DIV', {
					props: {className: 'bx-soa-pp-company-period'},
					html: deliveryCached.PERIOD_TEXT
				}));
			}
			
			inject = BX.create('DIV', {props: {className: 'bx-soa-pp-company-inject' + (!checked ? ' hidden' : '')}});
			if(checked)
				inject.appendChild(BX.create('DIV', {props: {className: 'bx-soa-pp-company-desc'}}));
			info.appendChild(inject);
			
			if(item.DESCRIPTION && item.DESCRIPTION.length) {
				info.appendChild(BX.create('DIV', {
					props: {className: 'bx-soa-pp-company-description'},
					html: item.DESCRIPTION
				}));
			}
			
			if(item.CALCULATE_DESCRIPTION) {
				info.appendChild(BX.create('DIV', {
					props: {className: 'bx-soa-pp-company-description'},
					html: item.CALCULATE_DESCRIPTION
				}));
			}
			
			if(checked) {
				extraServices = this.getDeliveryExtraServices(item);
				if(extraServices.length) {
					extraServicesNode = BX.create('DIV', {
						props: {className: 'bx-soa-pp-company-services'},
						children: extraServices
					});
					info.appendChild(extraServicesNode);
				}
			}
			
			itemNode = BX.create('DIV', {
				props: {className: 'bx-soa-pp-company-container'},
				children: [
					BX.create('DIV', {
						props: {
							className: 'bx-soa-pp-company' + (item.PRICE >= 0 || (deliveryCached && deliveryCached.PRICE >= 0) ? ' bx-has-price' : '') + (checked ? ' bx-selected' : '')
						},
						children: [label, info, price],
						events: {
							click: BX.proxy(this.selectDelivery, this)
						}
					})
				]
			});
					
			if(checked && this.result.LAST_ORDER_DATA.PICK_UP)
				this.lastSelectedDelivery = deliveryId;

			if(checked && this.params.DELIVERY_NO_AJAX != 'Y')
				this.deliveryCachedInfo[deliveryId] = item;

			return itemNode;
		},
			
		editFadeDeliveryContent: function(node) {
			var selectedDelivery = this.getSelectedDelivery(),
				name = this.params.SHOW_DELIVERY_PARENT_NAMES != 'N' ? selectedDelivery.NAME : selectedDelivery.OWN_NAME,
				errorNode = this.deliveryHiddenBlockNode.querySelector('div.alert.alert-error'),
				warningNode = this.deliveryHiddenBlockNode.querySelector('div.alert.alert-warning.alert-show'),
				extraService, logotype, imgSrc, arNodes, i;

			if(errorNode && errorNode.innerHTML)
				node.appendChild(errorNode.cloneNode(true));
			else
				this.getErrorContainer(node);

			if(warningNode && warningNode.innerHTML)
				node.appendChild(warningNode.cloneNode(true));

			if(selectedDelivery && selectedDelivery.NAME) {
				logotype = this.getImageSources(selectedDelivery, 'LOGOTIP');
				imgSrc = logotype && logotype.src_1x || this.defaultDeliveryLogo;
				node.appendChild(BX.create('DIV', {
					props: {className: 'bx-soa-pp-company-selected'},
					children: [
						BX.create('DIV', {
							props: {className: 'bx-soa-pp-company-selected-image'},
							children: [
								BX.create('IMG', {
									props: {
										src: imgSrc,
										alt: name
									}
								})
							]
						}),
						BX.create('DIV', {
							props: {className: 'bx-soa-pp-company-selected-title'},
							text: name
						}),
						BX.create('DIV', {
							props: {className: 'bx-soa-pp-company-selected-price'},
							children: this.getDeliveryPriceNodes(selectedDelivery)
						})
					]
				}));
				
				if(this.params.DELIVERY_FADE_EXTRA_SERVICES == 'Y' && BX.util.object_keys(selectedDelivery.EXTRA_SERVICES).length) {
					for(i in selectedDelivery.EXTRA_SERVICES) {
						if(selectedDelivery.EXTRA_SERVICES.hasOwnProperty(i)) {
							extraService = selectedDelivery.EXTRA_SERVICES[i];
							if(extraService.value && extraService.value != 'N' && extraService.canUserEditValue) {
								node.appendChild(BX.create('DIV', {
									props: {className: 'bx-soa-pp-company-selected'},
									children: [
										BX.create('DIV', {
											props: {className: 'bx-soa-pp-company-selected-title'},
											text: extraService.name
										}),
										BX.create('DIV', {
											props: {className: 'bx-soa-pp-company-selected-price'},
											text: extraService.viewControl
										})
									]
								}));
							}
						}
					}
				}
			} else {
				node.appendChild(BX.create('DIV', {text: BX.message('SOA_DELIVERY_SELECT_ERROR')}));
			}
			
			BX.bind(node.querySelector('.alert.alert-error'), 'click', BX.proxy(this.showByClick, this));
			BX.bind(node.querySelector('.alert.alert-warning'), 'click', BX.proxy(this.showByClick, this));
		},
			
		selectDelivery: function(event) {			
			if(!this.orderBlockNode)
				return;

			var target = event.target || event.srcElement,
				actionCheckbox = BX.hasClass(target, 'checkbox') ? target : BX.findParent(target, {className: 'checkbox'}),
				actionSection =  BX.hasClass(target, 'bx-soa-pp-company') ? target : BX.findParent(target, {className: 'bx-soa-pp-company'}),
				selectedSection = this.deliveryBlockNode.querySelector('.bx-soa-pp-company.bx-selected'),
				actionCheckboxInput, actionSectionInput, selectedSectionInput;

			if(actionCheckbox) {
				actionCheckboxInput = actionCheckbox.querySelector('input[type=checkbox]');
				if(actionCheckboxInput.checked) {
					actionCheckboxInput.checked = false;
				} else {
					actionCheckboxInput.checked = true;
				}
				$(actionCheckboxInput).change();
			} else if(actionSection) {			
				if(BX.hasClass(actionSection, 'bx-selected'))
					return BX.PreventDefault(event);
				
				actionSectionInput = actionSection.querySelector('input[type=checkbox]');
				BX.addClass(actionSection, 'bx-selected');
				actionSectionInput.checked = true;
			
				if(selectedSection) {
					selectedSectionInput = selectedSection.querySelector('input[type=checkbox]');
					BX.removeClass(selectedSection, 'bx-selected');
					selectedSectionInput.checked = false;
				}

				this.sendRequest();
			}
		},
		
		getSelectedDelivery: function() {
			var deliveryCheckbox = this.deliveryBlockNode.querySelector('input[type=checkbox][name=DELIVERY_ID]:checked'),
				currentDelivery = false,
				deliveryId, i;

			if(!deliveryCheckbox)
				deliveryCheckbox = this.deliveryHiddenBlockNode.querySelector('input[type=checkbox][name=DELIVERY_ID]:checked');

			if(!deliveryCheckbox)
				deliveryCheckbox = this.deliveryHiddenBlockNode.querySelector('input[type=hidden][name=DELIVERY_ID]');

			if(deliveryCheckbox) {
				deliveryId = deliveryCheckbox.value;

				for(i in this.result.DELIVERY) {
					if(this.result.DELIVERY[i].ID == deliveryId) {
						currentDelivery = this.result.DELIVERY[i];
						break;
					}
				}
			}

			return currentDelivery;
		},
		
		activatePickUp: function(deliveryName) {
			if(!this.pickUpBlockNode || !this.pickUpHiddenBlockNode)
				return;

			this.pickUpBlockNode.style.display = '';
			this.pickUpBlockNode.querySelector('.bx-soa-section-title-val').innerHTML = BX.util.htmlspecialchars(deliveryName);
			
			if(BX.hasClass(this.pickUpBlockNode, 'bx-active'))
				return;

			BX.addClass(this.pickUpBlockNode, 'bx-active');
			this.pickUpBlockNode.style.display = '';
		},

		deactivatePickUp: function() {
			if(!this.pickUpBlockNode || !this.pickUpHiddenBlockNode)
				return;

			if(!BX.hasClass(this.pickUpBlockNode, 'bx-active'))
				return;

			BX.removeClass(this.pickUpBlockNode, 'bx-active');
			this.pickUpBlockNode.style.display = 'none';
		},

		editPickUpBlock: function(active) {
			if(!this.pickUpBlockNode || !this.pickUpHiddenBlockNode || !BX.hasClass(this.pickUpBlockNode, 'bx-active') || !this.result.DELIVERY)
				return;

			this.initialized.pickup = false;

			if(active)
				this.editActivePickUpBlock(true);
			else
				this.editFadePickUpBlock();

			this.initialized.pickup = true;
		},

		editActivePickUpBlock: function(activeNodeMode) {
			var node = activeNodeMode ? this.pickUpBlockNode : this.pickUpHiddenBlockNode,
				pickUpContent, pickUpContentContainer, pickUpFooter;

			if(this.initialized.pickup) {
				BX.remove(BX.lastChild(node));
				node.appendChild(BX.firstChild(this.pickUpHiddenBlockNode));

				if(this.params.SHOW_NEAREST_PICKUP === 'Y' && this.maps && !this.maps.maxWaitTimeExpired) {
					this.maps.maxWaitTimeExpired = true;
					this.initPickUpPagination();
					this.editPickUpList(true);
					this.pickUpFinalAction();
				}

				if(this.maps && !this.pickUpMapFocused) {
					this.pickUpMapFocused = true;
					setTimeout(BX.proxy(this.maps.pickUpMapFocusWaiter, this.maps), 200);
				}
			} else {
				pickUpContent = node.querySelector('.bx-soa-section-content');
				if(!pickUpContent) {
					pickUpContent = this.getNewContainer();
					node.appendChild(pickUpContent);
				}
				BX.cleanNode(pickUpContent);
				
				pickUpContentContainer = BX.create('DIV', {props: {className: 'bx_soa_pickup'}});
				
				this.editPickUpMap(pickUpContentContainer);
				this.editPickUpLoader(pickUpContentContainer);

				pickUpContent.appendChild(pickUpContentContainer);
				
				if(this.params.SHOW_PICKUP_MAP != 'Y' || this.params.SHOW_NEAREST_PICKUP != 'Y') {
					this.initPickUpPagination();
					this.editPickUpList(true);
					this.pickUpFinalAction();
				}

				pickUpFooter = BX.create('DIV', {props: {className: 'bx-soa-item-footer'}});
				pickUpContent.appendChild(pickUpFooter);

				this.getBlockFooter(pickUpFooter);
			}
		},

		editFadePickUpBlock: function() {
			var pickUpContent = this.pickUpBlockNode.querySelector('.bx-soa-section-content'), newContent;

			if(this.initialized.pickup) {
				this.pickUpHiddenBlockNode.appendChild(pickUpContent);
			} else {
				this.editActivePickUpBlock(false);
				BX.remove(BX.lastChild(this.pickUpBlockNode));
			}

			newContent = this.getNewContainer();
			this.pickUpBlockNode.appendChild(newContent);

			this.editFadePickUpContent(newContent);
		},

		editFadePickUpContent: function(pickUpContainer) {
			var selectedPickUp = this.getSelectedPickUp(), html = '', logotype, imgSrc;

			if(selectedPickUp) {
				html += '<div class="bx-soa-pp-company-selected">';

				if(this.params.SHOW_STORES_IMAGES == 'Y') {
					logotype = this.getImageSources(selectedPickUp, 'IMAGE_ID');
					imgSrc = logotype.src_1x || this.defaultStoreLogo;

					html += '<div class="bx-soa-pp-company-selected-image">';
					html += '<img src="' + imgSrc + '" class="bx-soa-pickup-preview-img" alt="' + BX.util.htmlspecialchars(selectedPickUp.TITLE) + '"/>';
					html += '</div>';
				}

				html += '<div class="bx-soa-pp-company-selected-title">' + BX.util.htmlspecialchars(selectedPickUp.TITLE);
				if(selectedPickUp.ADDRESS)
					html += '<br /><span>' + BX.message('SOA_PICKUP_ADDRESS') + ': ' + BX.util.htmlspecialchars(selectedPickUp.ADDRESS) + '</span>';

				if(selectedPickUp.PHONE)
					html += '<br /><span>' + BX.message('SOA_PICKUP_PHONE') + ': ' + BX.util.htmlspecialchars(selectedPickUp.PHONE) + '</span>';

				if(selectedPickUp.SCHEDULE)
					html += '<br /><span>' + BX.message('SOA_PICKUP_WORK') + ': ' + BX.util.htmlspecialchars(selectedPickUp.SCHEDULE) + '</span>';

				if(selectedPickUp.DESCRIPTION)
					html += '<br /><span>' + BX.message('SOA_PICKUP_DESC') + ': ' + BX.util.htmlspecialchars(selectedPickUp.DESCRIPTION) + '</span>';

				html += '</div>';

				pickUpContainer.innerHTML = html;

				if(this.params.SHOW_STORES_IMAGES == 'Y') {
					BX.bind(pickUpContainer.querySelector('.bx-soa-pickup-preview-img'), 'click', BX.delegate(function(e) {
						this.popupShow(e, logotype && logotype.src_orig || imgSrc);
					}, this));
				}
			}
		},

		getPickUpInfoArray: function(storeIds) {
			if(!storeIds || storeIds.length <= 0)
				return [];

			var arr = [], i;

			for(i = 0; i < storeIds.length; i++)
				if(this.result.STORE_LIST[storeIds[i]])
					arr.push(this.result.STORE_LIST[storeIds[i]]);

			return arr;
		},

		getSelectedPickUp: function() {
			var pickUpInput = BX('BUYER_STORE'),
				currentPickUp, pickUpId,
				allStoresList = this.result.STORE_LIST,
				stores, i;

			if(pickUpInput) {
				pickUpId = pickUpInput.value;
				currentPickUp = allStoresList[pickUpId];

				if(!currentPickUp) {
					stores = this.getSelectedDelivery().STORE;
					if(stores) {
						for(i in stores) {
							if(stores.hasOwnProperty(i)) {
								currentPickUp = allStoresList[stores[i]];
								pickUpInput.setAttribute('value', stores[i]);
								break;
							}
						}
					}
				}
			}

			return currentPickUp;
		},

		//Checking delivery for pick ups. Displaying/hiding pick up block node.
		checkPickUpShow: function() {
			var currentDelivery = this.getSelectedDelivery(), name, stores;

			if(currentDelivery && currentDelivery.STORE && currentDelivery.STORE.length)
				stores = this.getPickUpInfoArray(currentDelivery.STORE);

			if(stores && stores.length) {
				name = this.params.SHOW_DELIVERY_PARENT_NAMES != 'N' ? currentDelivery.NAME : currentDelivery.OWN_NAME;
				currentDelivery.STORE_MAIN = currentDelivery.STORE;
				this.activatePickUp(name);
				this.editSection(this.pickUpBlockNode);
			} else {
				this.deactivatePickUp();
			}
		},

		geoLocationSuccessCallback: function(result) {
			var activeStores,
				currentDelivery = this.getSelectedDelivery();

			if(currentDelivery && currentDelivery.STORE) {
				activeStores = this.getPickUpInfoArray(currentDelivery.STORE);
			}

			if(activeStores && activeStores.length >= this.options.pickUpMap.minToShowNearestBlock) {
				this.editPickUpRecommendList(result.geoObjects.get(0));
			}

			this.initPickUpPagination();
			this.editPickUpList(true);
			this.pickUpFinalAction();
		},

		geoLocationFailCallback: function() {
			this.initPickUpPagination();
			this.editPickUpList(true);
			this.pickUpFinalAction();
		},

		initMaps: function() {
			this.maps = BX.Sale.OrderAjaxComponent.Maps.init(this);
			if(this.maps) {
				this.mapsReady = true;
				this.resizeMapContainers();

				if(this.params.SHOW_PICKUP_MAP === 'Y' && BX('pickUpMap')) {
					var currentDelivery = this.getSelectedDelivery();
					if(currentDelivery && currentDelivery.STORE && currentDelivery.STORE.length) {
						var activeStores = this.getPickUpInfoArray(currentDelivery.STORE);
					}

					if(activeStores && activeStores.length) {
						var selected = this.getSelectedPickUp();
						this.maps.initializePickUpMap(selected);

						if(this.params.SHOW_NEAREST_PICKUP === 'Y') {
							this.maps.showNearestPickups(BX.proxy(this.geoLocationSuccessCallback, this), BX.proxy(this.geoLocationFailCallback, this));
						}

						this.maps.buildBalloons(activeStores);
					}
				}

				if(this.params.SHOW_MAP_IN_PROPS === 'Y' && BX('propsMap')) {
					var propsMapData = this.getPropertyMapData();
					this.maps.initializePropsMap(propsMapData);
				}
			}
		},

		getPropertyMapData: function() {
			var currentProperty, locationId, k;
			var data = this.options.propertyMap.defaultMapPosition;

			for(k in this.result.ORDER_PROP.properties) {
				if(this.result.ORDER_PROP.properties.hasOwnProperty(k)) {
					currentProperty = this.result.ORDER_PROP.properties[k];
					if(currentProperty.IS_LOCATION == 'Y') {
						locationId = currentProperty.ID;
						break;
					}
				}
			}

			if(this.locations[locationId] && this.locations[locationId][0] && this.locations[locationId][0].coordinates) {
				currentProperty = this.locations[locationId][0].coordinates;

				var long = parseFloat(currentProperty.LONGITUDE),
					lat = parseFloat(currentProperty.LATITUDE);

				if(!isNaN(long) && !isNaN(lat) && long != 0 && lat != 0) {
					data.lon = long;
					data.lat = lat;
				}
			}

			return data;
		},

		resizeMapContainers: function() {
			var pickUpMapContainer = BX('pickUpMap'),
				propertyMapContainer = BX('propsMap'),
				resizeBy = this.propsBlockNode,
				width, height;

			if(resizeBy && (pickUpMapContainer || propertyMapContainer)) {
				width = resizeBy.clientWidth;
				height = parseInt(width / 16 * 9);

				if(this.params.SHOW_PICKUP_MAP === 'Y' && pickUpMapContainer) {
					pickUpMapContainer.style.height = height + 'px';
				}

				if(this.params.SHOW_MAP_IN_PROPS === 'Y' && propertyMapContainer) {
					propertyMapContainer.style.height = height + 'px';
				}
			}
		},

		editPickUpMap: function(pickUpContent) {
			pickUpContent.appendChild(BX.create('DIV', {
				props: {id: 'pickUpMap'},
				style: {width: '100%', marginBottom: '10px'}
			}));
		},

		editPickUpLoader: function(pickUpContent) {
			pickUpContent.appendChild(
				BX.create('DIV', {
					props: {id: 'pickUpLoader', className: 'text-center'},
					children: [BX.create('IMG', {props: {src: this.templateFolder + '/images/loader.gif'}})]
				})
			);
		},

		editPickUpList: function(isNew) {
			if(!this.pickUpPagination.currentPage || !this.pickUpPagination.currentPage.length)
				return;

			BX.remove(BX('pickUpLoader'));

			var pickUpList = BX.create('DIV', {props: {className: 'bx-soa-pickup-list main'}}),
				buyerStoreInput = BX('BUYER_STORE'),
				selectedStore,
				container, i, found = false,
				recommendList, selectedDelivery, currentStore, storeNode;

			if(buyerStoreInput)
				selectedStore = buyerStoreInput.value;

			recommendList = this.pickUpBlockNode.querySelector('.bx-soa-pickup-list.recommend');
			if(!recommendList)
				recommendList = this.pickUpHiddenBlockNode.querySelector('.bx-soa-pickup-list.recommend');

			if(!recommendList || !recommendList.querySelector('.bx-soa-pickup-list-item.bx-selected')) {
				selectedDelivery = this.getSelectedDelivery();
				if(selectedDelivery && selectedDelivery.STORE) {
					for(i = 0; i < selectedDelivery.STORE.length; i++)
						if(selectedDelivery.STORE[i] == selectedStore)
							found = true;
				}
			} else {
				found = true;
			}

			for(i = 0; i < this.pickUpPagination.currentPage.length; i++) {
				currentStore = this.pickUpPagination.currentPage[i];

				if(currentStore.ID == selectedStore || parseInt(selectedStore) == 0 || !found) {
					selectedStore = buyerStoreInput.value = currentStore.ID;
					found = true;
				}

				storeNode = this.createPickUpItem(currentStore, {selected: currentStore.ID == selectedStore});
				pickUpList.appendChild(storeNode);
			}
			
			if(!!isNew) {
				container = this.pickUpHiddenBlockNode.querySelector('.bx_soa_pickup');
				if(!container)
					container = this.pickUpBlockNode.querySelector('.bx_soa_pickup');

				container.appendChild(
					BX.create('DIV', {
						props: {className: 'bx-soa-pickup-subTitle'},
						html: this.params.MESS_PICKUP_LIST
					})
				);
				container.appendChild(pickUpList);
			} else {
				container = this.pickUpBlockNode.querySelector('.bx-soa-pickup-list.main');
				BX.insertAfter(pickUpList, container);
				BX.remove(container);
			}

			this.pickUpPagination.show && this.showPagination('pickUp', pickUpList);
		},

		pickUpFinalAction: function() {
			var selectedDelivery = this.getSelectedDelivery(),
				deliveryChanged;

			if(selectedDelivery) {
				deliveryChanged = this.lastSelectedDelivery !== parseInt(selectedDelivery.ID);
				this.lastSelectedDelivery = parseInt(selectedDelivery.ID);
			}

			if(deliveryChanged && this.pickUpBlockNode.id !== this.activeSectionId) {
				if(this.pickUpBlockNode.id !== this.activeSectionId) {
					this.editFadePickUpContent(BX.lastChild(this.pickUpBlockNode));
				}

				BX.removeClass(this.pickUpBlockNode, 'bx-step-completed');
			}

			this.maps && this.maps.pickUpFinalAction();
		},

		getStoreInfoHtml: function(currentStore) {
			var html = '';

			if(currentStore.ADDRESS)
				html += BX.message('SOA_PICKUP_ADDRESS') + ': ' + BX.util.htmlspecialchars(currentStore.ADDRESS) + '<br />';

			if(currentStore.PHONE)
				html += BX.message('SOA_PICKUP_PHONE') + ': ' + BX.util.htmlspecialchars(currentStore.PHONE) + '<br />';

			if(currentStore.SCHEDULE)
				html += BX.message('SOA_PICKUP_WORK') + ': ' + BX.util.htmlspecialchars(currentStore.SCHEDULE) + '<br />';

			if(currentStore.DESCRIPTION)
				html += BX.message('SOA_PICKUP_DESC') + ': ' + BX.util.htmlspecialchars(currentStore.DESCRIPTION) + '<br />';

			return html;
		},

		createPickUpItem: function(currentStore, options) {
			options = options || {};

			var imgClassName = 'bx-soa-pickup-l-item-detail',
				buttonClassName = 'bx-soa-pickup-l-item-btn',
				logoNode, logotype, html, storeNode, imgSrc;

			if(this.params.SHOW_STORES_IMAGES === 'Y') {
				logotype = this.getImageSources(currentStore, 'IMAGE_ID');
				imgSrc = logotype && logotype.src_1x || this.defaultStoreLogo;
				
				logoNode = BX.create('DIV', {
					props: {className: 'bx-soa-pickup-l-item-img-container'},
					children: [
						BX.create('IMG', {
							props: {
								src: imgSrc,
								className: 'bx-soa-pickup-l-item-img'
							},
							events: {
								click: BX.delegate(function(e) {
									this.popupShow(e, logotype && logotype.src_orig || imgSrc);
								}, this)
							}
						})
					]
				});
			}

			html = this.getStoreInfoHtml(currentStore);
			storeNode = BX.create('DIV', {
				props: {className: 'bx-soa-pickup-list-item', id: 'store-' + currentStore.ID},
				children: [
					BX.create('DIV', {
						props: {className: 'bx-soa-pickup-l-item-adress'},						
						children: options.distance ? [
							BX.create('I', {
								props: {
									className: 'icon-map-marker'
								}
							}),
							BX.util.htmlspecialchars(currentStore.ADDRESS),
							' ( ~' + options.distance + ' ' + BX.message('SOA_DISTANCE_KM') + ' ) '
						] : [
							BX.create('I', {
								props: {
									className: 'icon-map-marker'
								}
							}),
							BX.util.htmlspecialchars(currentStore.ADDRESS)
						]
					}),					
					BX.create('DIV', {
						props: {className: 'bx-soa-pickup-l-item-detail'},
						children: [
							logoNode,
							BX.create('DIV', {
								props: {className: 'bx-soa-pickup-l-item-info'},
								children: [
									BX.create('DIV', {props: {className: 'bx-soa-pickup-l-item-name'}, text: currentStore.TITLE}),
									BX.create('DIV', {props: {className: 'bx-soa-pickup-l-item-desc'}, html: html})
								]
							})
						]
					}),
					BX.create('DIV', {
						props: {className: buttonClassName},
						children: [
							BX.create('A', {
								attrs: {
									href: '',
									className: 'btn btn-buy',
									'role': 'button'
								},
								html: '<span>' + this.params.MESS_SELECT_PICKUP + '</span>',
								events: {
									click: BX.delegate(function(event) {
										this.selectStore(event);
										this.clickNextAction(event)
									}, this)
								}
							})
						]
					})
				],
				events: {
					click: BX.proxy(this.selectStore, this)
				}
			});
			
			if(options.selected)
				BX.addClass(storeNode, 'bx-selected');

			return storeNode;
		},

		editPickUpRecommendList: function(geoLocation) {
			if(!this.maps || !this.maps.canUseRecommendList() || !geoLocation) {
				return;
			}

			BX.remove(BX('pickUpLoader'));

			var recommendList = BX.create('DIV', {props: {className: 'bx-soa-pickup-list recommend'}}),
				buyerStoreInput = BX('BUYER_STORE'),
				selectedDelivery = this.getSelectedDelivery();

			var i, currentStore, currentStoreId, distance, storeNode, container;

			var recommendedStoreIds = this.maps.getRecommendedStoreIds(geoLocation);
			for(i = 0; i < recommendedStoreIds.length; i++) {
				currentStoreId = recommendedStoreIds[i];
				currentStore = this.getPickUpInfoArray([currentStoreId])[0];

				if(i === 0 && parseInt(selectedDelivery.ID) !== this.lastSelectedDelivery) {
					buyerStoreInput.value = parseInt(currentStoreId);
				}

				distance = this.maps.getDistance(geoLocation, currentStoreId);
				storeNode = this.createPickUpItem(currentStore, {
					selected: buyerStoreInput.value === currentStoreId,
					distance: distance
				});
				recommendList.appendChild(storeNode);

				if(selectedDelivery.STORE_MAIN) {
					selectedDelivery.STORE_MAIN.splice(selectedDelivery.STORE_MAIN.indexOf(currentStoreId), 1);
				}
			}

			container = this.pickUpHiddenBlockNode.querySelector('.bx_soa_pickup');
			if(!container) {
				container = this.pickUpBlockNode.querySelector('.bx_soa_pickup');
			}

			container.appendChild(
				BX.create('DIV', {
					props: {className: 'bx-soa-pickup-subTitle'},
					html: this.params.MESS_NEAREST_PICKUP_LIST
				})
			);
			container.appendChild(recommendList);
		},

		selectStore: function(event) {
			var storeItem,
				storeInput = BX('BUYER_STORE'),
				selectedPickUp, storeItemId, i, k, page,
				target, h1, h2;

			if(BX.type.isString(event)) {
				storeItem = BX('store-' + event);
				if(!storeItem) {
					for(i = 0; i < this.pickUpPagination.pages.length; i++) {
						page = this.pickUpPagination.pages[i];
						for(k = 0; k < page.length; k++) {
							if(page[k].ID == event) {
								this.showPickUpItemsPage(++i);
								break;
							}
						}
					}
					storeItem = BX('store-' + event);
				}
			} else {
				target = event.target || event.srcElement;
				storeItem = BX.hasClass(target, 'bx-soa-pickup-list-item')
					? target
					: BX.findParent(target, {className: 'bx-soa-pickup-list-item'});
			}

			if(storeItem && storeInput) {
				if(BX.hasClass(storeItem, 'bx-selected'))
					return;

				selectedPickUp = this.pickUpBlockNode.querySelector('.bx-selected');
				storeItemId = storeItem.id.substr('store-'.length);

				BX.removeClass(selectedPickUp, 'bx-selected');

				h1 = storeItem.clientHeight;
				storeItem.style.overflow = 'hidden';
				BX.addClass(storeItem, 'bx-selected');
				h2 = storeItem.clientHeight;
				storeItem.style.height = h1 + 'px';

				new BX.easing({
					duration: 300,
					start: {height: h1, opacity: 0},
					finish: {height: h2, opacity: 100},
					transition: BX.easing.transitions.quad,
					step: function(state) {
						storeItem.style.height = state.height + "px";
					},
					complete: function() {
						storeItem.removeAttribute('style');
					}
				}).animate();

				storeInput.setAttribute('value', storeItemId);
				this.maps && this.maps.selectBalloon(storeItemId);
			}
		},

		getDeliverySortedArray: function(objDelivery) {
			var deliveries = [],
				problemDeliveries = [],
				sortFunc = function(a, b) {
					var sort = parseInt(a.SORT) - parseInt(b.SORT);
					if(sort === 0) {
						return a.OWN_NAME.toLowerCase() > b.OWN_NAME.toLowerCase()
							? 1
							: (a.OWN_NAME.toLowerCase() < b.OWN_NAME.toLowerCase() ? -1 : 0);
					} else {
						return sort;
					}
				},
				k;

			for(k in objDelivery) {
				if(objDelivery.hasOwnProperty(k)) {
					if(this.params.SHOW_NOT_CALCULATED_DELIVERIES === 'L' && objDelivery[k].CALCULATE_ERRORS) {
						problemDeliveries.push(objDelivery[k]);
					} else {
						deliveries.push(objDelivery[k]);
					}
				}
			}

			deliveries.sort(sortFunc);
			problemDeliveries.sort(sortFunc);

			return deliveries.concat(problemDeliveries);
		},

		editPropsBlock: function(active) {
			if(!this.propsBlockNode || !this.propsHiddenBlockNode || !this.result.ORDER_PROP)
				return;

			if(active)
				this.editActivePropsBlock(true);
			else
				this.editFadePropsBlock();

			this.initialized.props = true;
			this.appendGuestCaptcha(this.propsBlockNode ? this.propsBlockNode.querySelector('.bx-soa-section-content') : null);
		},

		appendGuestCaptcha: function(propsContent) {
			var captcha = this.result.OFTAL_CAPTCHA || {};
			var wrap, sid, img, input, footer;

			if(!propsContent || captcha.REQUIRED !== 'Y' || !captcha.SID) {
				return;
			}
			if(propsContent.querySelector('[name="captcha_word"]')) {
				this.refreshGuestCaptcha();
				return;
			}

			img = BX.create('IMG', {
				props: {
					src: '/bitrix/tools/captcha.php?captcha_sid=' + captcha.SID,
					width: 150,
					height: 36,
					alt: 'Код с картинки'
				}
			});
			input = BX.create('INPUT', {
				attrs: {autocomplete: 'off', inputmode: 'numeric', pattern: '[0-9]{5}'},
				props: {
					type: 'text',
					name: 'captcha_word',
					className: 'form-control',
					maxLength: 5,
					placeholder: 'Код'
				}
			});
			wrap = BX.create('DIV', {
				props: {className: 'form-group oftal-order-captcha', id: 'oftal-order-captcha'},
				children: [
					BX.create('DIV', {
						props: {className: 'bx-soa-label'},
						html: 'Код с картинки <span class="bx-soa-starrequired">*</span>'
					}),
					sid = BX.create('INPUT', {
						props: {type: 'hidden', name: 'captcha_sid', value: captcha.SID}
					}),
					BX.create('DIV', {
						props: {className: 'oftal-order-captcha-row'},
						children: [img, input]
					}),
					BX.create('DIV', {
						props: {className: 'oftal-order-captcha-error', id: 'oftal-order-captcha-error'},
						style: {display: 'none', color: '#a94442', marginTop: '8px'},
						text: 'Введите код с картинки'
					})
				]
			});

			footer = propsContent.querySelector('.bx-soa-more');
			if(footer) {
				propsContent.insertBefore(wrap, footer);
			} else {
				propsContent.appendChild(wrap);
			}
			if(window.s4BindCaptchaInputs) {
				window.s4BindCaptchaInputs(wrap);
			}
		},

		refreshGuestCaptcha: function() {
			var captcha = this.result.OFTAL_CAPTCHA || {};
			var form = BX('bx-soa-order-form');
			var sidInput, img, wordInput;

			if(!form || captcha.REQUIRED !== 'Y' || !captcha.SID) {
				return;
			}
			sidInput = form.querySelector('input[name="captcha_sid"]');
			img = form.querySelector('.oftal-order-captcha img');
			wordInput = form.querySelector('input[name="captcha_word"]');
			if(sidInput) {
				sidInput.value = captcha.SID;
			}
			if(img) {
				img.src = '/bitrix/tools/captcha.php?captcha_sid=' + captcha.SID;
			}
			if(wordInput) {
				wordInput.value = '';
			}
		},

		isGuestCaptchaFilled: function() {
			var captcha = this.result.OFTAL_CAPTCHA || {};
			var form = BX('bx-soa-order-form');
			var input;

			if(captcha.REQUIRED !== 'Y') {
				return true;
			}
			input = form ? form.querySelector('input[name="captcha_word"]') : null;
			return !!(input && /^\d{5}$/.test(String(input.value || '').replace(/\D+/g, '')));
		},

		showGuestCaptchaError: function() {
			var errorNode = BX('oftal-order-captcha-error');
			var wrap = BX('oftal-order-captcha');

			if(errorNode) {
				errorNode.style.display = 'block';
			}
			if(wrap) {
				this.animateScrollTo(wrap, 800, 50);
			}
		},

		editActivePropsBlock: function(activeNodeMode) {
			var node = activeNodeMode ? this.propsBlockNode : this.propsHiddenBlockNode,
				propsContent, selectedDelivery, showPropMap = false, i, validationErrors;

			if(this.initialized.props) {
				BX.remove(BX.lastChild(node));
				node.appendChild(BX.firstChild(this.propsHiddenBlockNode));
				this.maps && setTimeout(BX.proxy(this.maps.propsMapFocusWaiter, this.maps), 200);
			} else {
				propsContent = node.querySelector('.bx-soa-section-content');
				if(!propsContent) {
					propsContent = this.getNewContainer();
					node.appendChild(propsContent);
				} else {
					BX.cleanNode(propsContent);
				}

				this.getErrorContainer(propsContent);
				
				selectedDelivery = this.getSelectedDelivery();

				if(selectedDelivery && this.params.SHOW_MAP_IN_PROPS === 'Y' && this.params.SHOW_MAP_FOR_DELIVERIES && this.params.SHOW_MAP_FOR_DELIVERIES.length) {
					for(i = 0; i < this.params.SHOW_MAP_FOR_DELIVERIES.length; i++) {
						if(parseInt(selectedDelivery.ID) === parseInt(this.params.SHOW_MAP_FOR_DELIVERIES[i])) {
							showPropMap = true;
							break;
						}
					}
				}

				this.editPropsItems(propsContent);
				showPropMap && this.editPropsMap(propsContent);

				if(this.params.HIDE_ORDER_DESCRIPTION !== 'Y') {
					this.editPropsComment(propsContent);
				}

				this.appendGuestCaptcha(propsContent);
				
				this.getBlockFooter(propsContent);

				if(this.propsBlockNode.getAttribute('data-visited') === 'true') {
					validationErrors = this.isValidPropertiesBlock(true);
					if(validationErrors.length)
						BX.addClass(this.propsBlockNode, 'bx-step-error');
					else
						BX.removeClass(this.propsBlockNode, 'bx-step-error');
				}
			}
		},

		editFadePropsBlock: function() {
			var propsContent = this.propsBlockNode.querySelector('.bx-soa-section-content'), newContent;

			if(this.initialized.props) {
				this.propsHiddenBlockNode.appendChild(propsContent);
			} else {
				this.editActivePropsBlock(false);
				BX.remove(BX.lastChild(this.propsBlockNode));
			}

			newContent = this.getNewContainer();
			this.propsBlockNode.appendChild(newContent);

			this.editFadePropsContent(newContent);
		},

		editFadePropsContent: function(node) {
			if(!node || !this.locationsInitialized)
				return;

			var errorNode = this.propsHiddenBlockNode.querySelector('.alert'),
				personType = this.getSelectedPersonType(),
				fadeParamName, props,
				group, property, groupIterator, propsIterator, i, validPropsErrors;

			BX.cleanNode(node);

			if(errorNode)
				node.appendChild(errorNode.cloneNode(true));

			if(personType) {
				fadeParamName = 'PROPS_FADE_LIST_' + personType.ID;
				props = this.params[fadeParamName];
			}

			if(!props || props.length === 0) {
				node.innerHTML += '<div class="bx-soa-label">' + BX.message('SOA_ORDER_PROPS') + '</strong>';
			} else {
				groupIterator = this.fadedPropertyCollection.getGroupIterator();
				while(group = groupIterator()) {
					propsIterator = group.getIterator();
					while(property = propsIterator()) {
						for(i = 0; i < props.length; i++)
							if(props[i] == property.getId() && property.getSettings()['IS_ZIP'] != 'Y')
								this.getPropertyRowNode(property, node, true);
					}
				}
			}

			if(this.propsBlockNode.getAttribute('data-visited') === 'true') {
				validPropsErrors = this.isValidPropertiesBlock();
				if(validPropsErrors.length)
					this.showError(this.propsBlockNode, validPropsErrors);
			}

			BX.bind(node.querySelector('.alert.alert-error'), 'click', BX.proxy(this.showByClick, this));
			BX.bind(node.querySelector('.alert.alert-warning'), 'click', BX.proxy(this.showByClick, this));
		},

		editPropsItems: function(propsNode) {
			if(!this.result.ORDER_PROP || !this.propertyCollection)
				return;

			var group, property, groupIterator = this.propertyCollection.getGroupIterator(), propsIterator;
			
			while(group = groupIterator()) {
				propsIterator =  group.getIterator();
				while(property = propsIterator()) {
					if(this.deliveryLocationInfo.loc == property.getId() || this.deliveryLocationInfo.zip == property.getId() || this.deliveryLocationInfo.city == property.getId())
						continue;

					this.getPropertyRowNode(property, propsNode, false);
				}
			}
		},

		getPropertyRowNode: function(property, propsItemsContainer, disabled) {
			var propsItemNode = BX.create('DIV', {props: {className: 'form-group'}}),
				textHtml = '',
				propertyType = property.getType() || '',
				propertyDesc = property.getDescription() || '',
				label;

			if(disabled) {
				BX.addClass(propsItemNode, "text");
				propsItemNode.innerHTML = '<div class="bx-soa-label">' + BX.util.htmlspecialchars(property.getName()) + '</div>';
			} else {
				BX.addClass(propsItemNode, "bx-soa-customer-field");

				textHtml += BX.util.htmlspecialchars(property.getName());

				if(property.isRequired())
					textHtml += '<span class="bx-soa-starrequired">*</span> ';
				
				if(propertyDesc.length && propertyType != 'STRING' && propertyType != 'NUMBER' && propertyType != 'DATE')
					textHtml += ' <small>(' + BX.util.htmlspecialchars(propertyDesc) + ')</small>';

				label = BX.create('DIV', {
					attrs: {'data-id': 'soa-property-' + property.getId()},
					props: {className: 'bx-soa-label'},
					html: textHtml
				});
				propsItemNode.setAttribute('data-property-id-row', property.getId());
				propsItemNode.appendChild(label);
			}

			switch(propertyType) {
				case 'LOCATION':
					this.insertLocationProperty(property, propsItemNode, disabled);
					break;
				case 'DATE':
					this.insertDateProperty(property, propsItemNode, disabled);
					break;
				case 'FILE':
					this.insertFileProperty(property, propsItemNode, disabled);
					break;
				case 'STRING':
					this.insertStringProperty(property, propsItemNode, disabled);
					break;
				case 'ENUM':
					this.insertEnumProperty(property, propsItemNode, disabled);
					break;
				case 'Y/N':
					this.insertYNProperty(property, propsItemNode, disabled);
					break;
				case 'NUMBER':
					this.insertNumberProperty(property, propsItemNode, disabled);
			}

			propsItemsContainer.appendChild(propsItemNode);
		},

		insertLocationProperty: function(property, propsItemNode, disabled) {
			var propRow, propNodes, locationString, currentLocation, insertedLoc, propContainer, i, k, values = [];

			if(property.getId() in this.locations) {
				if(disabled) {
					propRow = this.propsHiddenBlockNode.querySelector('[data-property-id-row="' + property.getId() + '"]');
					if(propRow) {
						propNodes = propRow.querySelectorAll('div.bx-soa-loc');
						for(i = 0; i < propNodes.length; i++) {
							locationString = this.getLocationString(propNodes[i]);
							values.push(locationString.length ? BX.util.htmlspecialchars(locationString) : BX.message('SOA_NOT_SELECTED'));
						}
					}
					propsItemNode.innerHTML += '<div>' + values.join('<br />') + '</div>';
				} else {
					propContainer = BX.create('DIV', {props: {className: 'soa-property-container'}});
					propRow = this.locations[property.getId()];
					for(i = 0; i < propRow.length; i ++) {
						currentLocation = propRow[i] ? propRow[i].output : {};
						insertedLoc = BX.create('DIV', {props: {className: 'bx-soa-loc'}, html: currentLocation.HTML});

						if(property.isMultiple())
							insertedLoc.style.marginBottom = '12px';

						propContainer.appendChild(insertedLoc);

						for(k in currentLocation.SCRIPT) {
							if(currentLocation.SCRIPT.hasOwnProperty(k))
								BX.evalGlobal(currentLocation.SCRIPT[k].JS);
						}
					}

					if(property.isMultiple()) {
						propContainer.appendChild(
							BX.create('DIV', {
								attrs: {'data-prop-id': property.getId()},
								props: {className: 'btn btn-buy'},
								html: '<span>' + BX.message('ADD_DEFAULT') + '</span>',
								events: {
									click: BX.proxy(this.addLocationProperty, this)
								}
							})
						);
					}

					propsItemNode.appendChild(propContainer);
				}
			}
		},

		addLocationProperty: function(e) {
			var target = e.target || e.srcElement,
				propId = target.getAttribute('data-prop-id'),
				lastProp = BX.previousSibling(target),
				insertedLoc, k, input, index = 0,
				prefix = 'sls-',
				randomStr = BX.util.getRandomString(5);

			if(BX.hasClass(lastProp, 'bx-soa-loc')) {
				if(this.locationsTemplate == 'search') {
					input = lastProp.querySelector('input[type=text][class=dropdown-field]');
					if(input)
						index = parseInt(input.name.substring(input.name.indexOf('[') + 1, input.name.indexOf(']'))) + 1;
				} else {
					input = lastProp.querySelectorAll('input[type=hidden]');
					if(input.length) {
						input = input[input.length - 1];
						index = parseInt(input.name.substring(input.name.indexOf('[') + 1, input.name.indexOf(']'))) + 1;
					}
				}
			}

			if(this.cleanLocations[propId]) {
				insertedLoc = BX.create('DIV', {
					props: {className: 'bx-soa-loc'},
					style: {marginBottom: '12px'},
					html: this.cleanLocations[propId].HTML.split('#key#').join(index).replace(/sls-\d{5}/g, prefix + randomStr)
				});
				target.parentNode.insertBefore(insertedLoc, target);

				BX.saleOrderAjax.addPropertyDesc({
					id: propId + '_' + index,
					attributes: {
						id: propId + '_' + index,
						type: 'LOCATION',
						valueSource: 'form'
					}
				});

				for(k in this.cleanLocations[propId].SCRIPT)
					if(this.cleanLocations[propId].SCRIPT.hasOwnProperty(k))
						BX.evalGlobal(this.cleanLocations[propId].SCRIPT[k].JS.split('_key__').join('_' + index).replace(/sls-\d{5}/g, prefix + randomStr));

				BX.saleOrderAjax.initDeferredControl();
			}
		},

		insertDateProperty: function(property, propsItemNode, disabled) {
			var prop, dateInputs, values, i,
				propContainer, inputText;

			if(disabled) {
				prop = this.propsHiddenBlockNode.querySelector('div[data-property-id-row="' + property.getId() + '"]');
				if(prop) {
					values = [];
					dateInputs = prop.querySelectorAll('input[type=text]');

					for(i = 0; i < dateInputs.length; i++)
						if(dateInputs[i].value && dateInputs[i].value.length)
							values.push(dateInputs[i].value);

					propsItemNode.innerHTML += '<div>' + this.valuesToString(values) + '</div>';
				}
			} else {
				propContainer = BX.create('DIV', {props: {className: 'soa-property-container'}});
				property.appendTo(propContainer);
				propsItemNode.appendChild(propContainer);
				inputText = propContainer.querySelectorAll('input[type=text]');

				for(i = 0; i < inputText.length; i++)
					this.alterDateProperty(property.getSettings(), inputText[i]);

				this.alterProperty(property.getSettings(), propContainer);
				this.bindValidation(property.getId(), propContainer);
			}
		},

		insertFileProperty: function(property, propsItemNode, disabled) {
			var prop, fileLinks, values, i, html,
				saved, propContainer;

			if(disabled) {
				prop = this.propsHiddenBlockNode.querySelector('div[data-property-id-row="' + property.getId() + '"]');
				if(prop) {
					values = [];
					fileLinks = prop.querySelectorAll('a');

					for(i = 0; i < fileLinks.length; i++) {
						html = fileLinks[i].innerHTML;
						if(html.length)
							values.push(html);
					}

					propsItemNode.innerHTML += '<div>' + this.valuesToString(values) + '</div>';
				}
			} else {
				saved = this.savedFilesBlockNode.querySelector('div[data-property-id-row="' + property.getId() + '"]');
				if(saved)
					propContainer = saved.querySelector('div.soa-property-container');

				if(propContainer) {
					propsItemNode.appendChild(propContainer);
				} else {
					propContainer = BX.create('DIV', {props: {className: 'soa-property-container'}});
					property.appendTo(propContainer);
					propsItemNode.appendChild(propContainer);
					this.alterProperty(property.getSettings(), propContainer);
				}
			}
		},

		insertStringProperty: function(property, propsItemNode, disabled) {
			var prop, inputs, values, i, propContainer;
			
			if(disabled) {
				prop = this.propsHiddenBlockNode.querySelector('div[data-property-id-row="' + property.getId() + '"]');
				if(prop) {
					values = [];
					inputs = prop.querySelectorAll('input[type=text]');
					if(inputs.length == 0)
						inputs = prop.querySelectorAll('textarea');

					if(inputs.length) {
						for(i = 0; i < inputs.length; i++) {
							if(inputs[i].value.length) {
								if(property.getSettings()['IS_PHONE'] == 'Y' && property.getSettings()['MULTIPLE'] != 'Y' && !!this.params.PHONE_MASK) {
									if(this.iti[property.getId()].getNumber() != '')
										values.push(this.iti[property.getId()].getNumber().replace('+', ''));
									else if(property.getSettings()['VALUE'] != '')
										values.push(property.getSettings()['VALUE']);
									else
										values.push(this.iti[property.getId()].getSelectedCountryData().dialCode + inputs[i].value.replace(' ', '').replace(/\-/g, ''));
								} else {
									values.push(inputs[i].value);
								}
							}
						}
					}

					propsItemNode.innerHTML += '<div>' + this.valuesToString(values) + '</div>';
				}
			} else {
				propContainer = BX.create('DIV', {props: {className: 'soa-property-container'}});
				property.appendTo(propContainer);
				propsItemNode.appendChild(propContainer);
				this.alterProperty(property.getSettings(), propContainer);
				this.bindValidation(property.getId(), propContainer);
			}
		},

		insertEnumProperty: function(property, propsItemNode, disabled) {
			var prop, inputs, values, i, propContainer;

			if(disabled) {
				prop = this.propsHiddenBlockNode.querySelector('div[data-property-id-row="' + property.getId() + '"]');
				if(prop) {
					values = [];
					inputs = prop.querySelectorAll('input[type=radio]');
					if(inputs.length) {
						for(i = 0; i < inputs.length; i++) {
							if(inputs[i].checked)
								values.push(inputs[i].nextSibling.nodeValue);
						}
					}
					inputs = prop.querySelectorAll('option');
					if(inputs.length) {
						for(i = 0; i < inputs.length; i++) {
							if(inputs[i].selected)
								values.push(inputs[i].innerHTML);
						}
					}

					propsItemNode.innerHTML += '<div>' + this.valuesToString(values) + '</div>';
				}
			} else {
				propContainer = BX.create('DIV', {props: {className: 'soa-property-container'}});
				property.appendTo(propContainer);
				propsItemNode.appendChild(propContainer);
				this.bindValidation(property.getId(), propContainer);
			}
		},

		insertYNProperty: function(property, propsItemNode, disabled) {
			var prop, inputs, values, i, propContainer, label;

			if(disabled) {
				prop = this.propsHiddenBlockNode.querySelector('div[data-property-id-row="' + property.getId() + '"]');
				if(prop) {
					values = [];
					inputs = prop.querySelectorAll('input[type=checkbox]');

					for(i = 0; i < inputs.length; i+=2)
						values.push(inputs[i].checked ? BX.message('SOA_YES') : BX.message('SOA_NO'));

					propsItemNode.innerHTML += '<div>' + this.valuesToString(values) + '</div>';
				}
			} else {
				propContainer = BX.create('DIV', {props: {className: 'soa-property-container checkbox'}});
				label = BX.create('LABEL');
				property.appendTo(label);				
				label.appendChild(BX.create('SPAN', {
					props: {
						className: 'check-cont'
					},
					children: [
						BX.create('SPAN', {
							props: {
								className: 'check'
							},
							children: [
								BX.create('I', {
									props: {
										className: 'icon-ok-b'
									}
								})
							]
						})
					]
				}));
				propContainer.appendChild(label);
				propsItemNode.appendChild(propContainer);
				this.alterProperty(property.getSettings(), propContainer);
				this.bindValidation(property.getId(), propContainer);
			}
		},

		insertNumberProperty: function(property, propsItemNode, disabled) {
			var prop, inputs, values, i, propContainer;

			if(disabled) {
				prop = this.propsHiddenBlockNode.querySelector('div[data-property-id-row="' + property.getId() + '"]');
				if(prop) {
					values = [];
					inputs = prop.querySelectorAll('input[type=text]');

					for(i = 0; i < inputs.length; i++)
						if(inputs[i].value.length)
							values.push(inputs[i].value);

					propsItemNode.innerHTML += '<div>' + this.valuesToString(values) + '</div>';
				}
			} else {
				propContainer = BX.create('DIV', {props: {className: 'soa-property-container'}});
				property.appendTo(propContainer);
				propsItemNode.appendChild(propContainer);
				this.alterProperty(property.getSettings(), propContainer);
				this.bindValidation(property.getId(), propContainer);
			}
		},

		valuesToString: function(values) {
			var str = values.join(', ');

			return str.length ? BX.util.htmlspecialchars(str) : BX.message('SOA_NOT_SELECTED');
		},

		alterProperty: function(settings, propContainer) {
			var divs = BX.findChildren(propContainer, {tagName: 'DIV'}),
				i, textNode, inputs, del, add,
				fileInputs, accepts, fileTitles;

			if(divs && divs.length) {
				for(i = 0; i < divs.length; i++) {
					divs[i].style.marginBottom = '12px';
				}
			}

			textNode = propContainer.querySelector('input[type=text]');
			if(!textNode)
				textNode = propContainer.querySelector('textarea');

			if(textNode) {
				textNode.id = 'soa-property-' + settings.ID;
				if(settings.IS_ADDRESS == 'Y')
					textNode.setAttribute('autocomplete', 'address');
				if(settings.IS_EMAIL == 'Y')
					textNode.setAttribute('autocomplete', 'email');
				if(settings.IS_PAYER == 'Y')
					textNode.setAttribute('autocomplete', 'name');
				if(settings.IS_PHONE == 'Y')
					textNode.setAttribute('autocomplete', 'tel');

				if(settings.PATTERN && settings.PATTERN.length) {
					textNode.removeAttribute('pattern');
				}
				
				if(settings.IS_PHONE == 'Y' && settings.MULTIPLE != 'Y' && !!this.params.PHONE_MASK) {
					if(settings.VALUE != '') {
						textNode.value = '+' + settings.VALUE;
					} else if(BX.getCookie(BX.message('COOKIE_NAME') + '_ENEXT_FORMS_PHONE')) {
						textNode.value = decodeURIComponent(BX.getCookie(BX.message('COOKIE_NAME') + '_ENEXT_FORMS_PHONE').replace(/\+/g, ' '));
					}

					this.iti[settings.ID] = window.intlTelInput(textNode, {
						autoHideDialCode: false,
						autoPlaceholder : 'aggressive',					
						customPlaceholder: function(selectedCountryPlaceholder, selectedCountryData) {
							return selectedCountryPlaceholder.replace(/[0-9]/g, '_');
						},
						initialCountry: BX.getCookie(BX.message('COOKIE_NAME') + '_ENEXT_FORMS_COUNTRY') ? BX.getCookie(BX.message('COOKIE_NAME') + '_ENEXT_FORMS_COUNTRY') : (this.initialCountry != '' ? this.initialCountry : this.params.INITIAL_COUNTRY),
						nationalMode: false,
						preferredCountries: ['ru', 'by', 'kz'],
						excludeCountries: ['ua'],
						separateDialCode: true,
						utilsScript: '/bitrix/js/altop.enext/intlTelInput/utils.js'
					});
					
					this.iti[settings.ID].promise.then(BX.delegate(function() {
						if(textNode.placeholder == '')
							this.iti[settings.ID]._updatePlaceholder();
						
						Inputmask(textNode.placeholder.replace(/_/g, '9')).mask(textNode);
					}, this));
					
					textNode.addEventListener('countrychange', BX.delegate(function(e) {
						var target = e.currentTarget;
						target.value = '';
						Inputmask(target.placeholder.replace(/_/g, '9')).mask(target);
						target.blur();
						target.focus();
					}, this));
				}
			}

			inputs = propContainer.querySelectorAll('input[type=text]');
			for(i = 0; i < inputs.length; i++) {
				if(settings.IS_PHONE != 'Y' || (settings.IS_PHONE == 'Y' && !this.params.PHONE_MASK)) {
					inputs[i].placeholder = settings.DESCRIPTION;
				}
				BX.addClass(inputs[i], 'form-control bx-soa-customer-input bx-ios-fix');
			}

			inputs = propContainer.querySelectorAll('select');
			for(i = 0; i < inputs.length; i++)
				BX.addClass(inputs[i], 'form-control');

			inputs = propContainer.querySelectorAll('textarea');
			for(i = 0; i < inputs.length; i++) {
				inputs[i].placeholder = settings.DESCRIPTION;
				BX.addClass(inputs[i], 'form-control bx-ios-fix');
			}
			
			if(settings.TYPE != 'Y/N') {
				del = propContainer.querySelectorAll('label');
				for(i = 0; i < del.length; i++)
					BX.remove(del[i]);
			}

			if(settings.TYPE == 'FILE') {
				if(settings.ACCEPT && settings.ACCEPT.length) {
					fileInputs = propContainer.querySelectorAll('input[type=file]');
					accepts = this.getFileAccepts(settings.ACCEPT);
					for(i = 0; i < fileInputs.length; i++)
						fileInputs[i].setAttribute('accept', accepts);
				}

				fileTitles = propContainer.querySelectorAll('a');
				for(i = 0; i < fileTitles.length; i++) {
					BX.addClass(fileTitles[i], 'bx-soa-file');
					BX.bind(fileTitles[i], 'click', function(e){
						var target = e.target || e.srcElement,
							fileInput = target && target.nextSibling && target.nextSibling.nextSibling;

						if(fileInput)
							BX.fireEvent(fileInput, 'change');
					});
				}
			}

			add = propContainer.querySelectorAll('input[type=button]');
			for(i = 0; i < add.length; i++) {
				BX.addClass(add[i], 'btn btn-buy');

				if(settings.MULTIPLE == 'Y' && i == add.length - 1)
					continue;

				if(settings.TYPE == 'FILE') {
					BX.prepend(add[i], add[i].parentNode);
					BX.adjust(add[i], {props: {className: 'btn btn-default'}});
				}
			}

			if(add.length) {
				add = add[add.length - 1];
				BX.bind(add, 'click', BX.delegate(function(e) {
					var target = e.target || e.srcElement,
						targetContainer = BX.findParent(target, {tagName: 'div', className: 'soa-property-container'}),
						del = targetContainer.querySelector('label'),
						add = targetContainer.querySelectorAll('input[type=button]'),
						textInputs = targetContainer.querySelectorAll('input[type=text]'),
						textAreas = targetContainer.querySelectorAll('textarea'),
						divs = BX.findChildren(targetContainer, {tagName: 'DIV'});

					var i, fileTitles, fileInputs, accepts;

					if(divs && divs.length) {
						for(i = 0; i < divs.length; i++) {
							divs[i].style.marginBottom = '12px';
						}
					}

					this.bindValidation(settings.ID, targetContainer);

					if(add.length && add[add.length - 2]) {
						BX.prepend(add[add.length - 2], add[add.length - 2].parentNode);
						BX.addClass(add[add.length - 2], 'btn btn-default');
					}

					del && BX.remove(del);
					if(textInputs.length) {
						textInputs[textInputs.length - 1].placeholder = settings.DESCRIPTION;
						BX.addClass(textInputs[textInputs.length - 1], 'form-control bx-soa-customer-input bx-ios-fix');
						if(settings.TYPE == 'DATE')
							this.alterDateProperty(settings, textInputs[textInputs.length - 1]);

						if(settings.PATTERN && settings.PATTERN.length)
							textInputs[textInputs.length - 1].removeAttribute('pattern');
					}

					if(textAreas.length) {
						textAreas[textAreas.length - 1].placeholder = settings.DESCRIPTION;
						BX.addClass(textAreas[textAreas.length - 1], 'form-control bx-ios-fix');
					}

					if(settings.TYPE == 'FILE') {
						if(settings.ACCEPT && settings.ACCEPT.length) {
							fileInputs = propContainer.querySelectorAll('input[type=file]');
							accepts = this.getFileAccepts(settings.ACCEPT);
							for(i = 0; i < fileInputs.length; i++)
								fileInputs[i].setAttribute('accept', accepts);
						}

						fileTitles = targetContainer.querySelectorAll('a');
						BX.addClass(fileTitles[fileTitles.length - 1], 'bx-soa-file');
						BX.bind(fileTitles[fileTitles.length - 1], 'click', function(e){
							var target = e.target || e.srcElement,
								fileInput = target && target.nextSibling && target.nextSibling.nextSibling;

							if(fileInput)
								setTimeout(function(){BX.fireEvent(fileInput, 'change');}, 10);
						});
					}
				}, this));
			}
		},

		alterDateProperty: function(settings, inputText) {
			var parentNode = BX.findParent(inputText, {tagName: 'DIV'}),
				addon;

			BX.addClass(parentNode, 'input-group');
			addon = BX.create('DIV', {
				props: {className: 'input-group-addon'},
				children: [BX.create('I', {props: {className: 'bx-calendar'}})]
			});
			BX.insertAfter(addon, inputText);
			BX.remove(parentNode.querySelector('input[type=button]'));
			BX.bind(addon, 'click', BX.delegate(function(e) {
				var target = e.target || e.srcElement,
					parentNode = BX.findParent(target, {tagName: 'DIV', className: 'input-group'});

				BX.calendar({
					node: parentNode.querySelector('.input-group-addon'),
					field: parentNode.querySelector('input[type=text]').name,
					form: '',
					bTime: settings.TIME == 'Y',
					bHideTime: false
				});
			}, this));
		},

		isValidForm: function() {
			if(!this.options.propertyValidation)
				return true;

			var regionErrors = this.isValidRegionBlock(),
				propsErrors = this.isValidPropertiesBlock(),
				navigated = false, tooltips, i;

			if(regionErrors.length) {
				navigated = true;
				this.animateScrollTo(this.regionBlockNode, 800, 50);
			}

			if(propsErrors.length && !navigated) {
				if(this.activeSectionId == this.propsBlockNode.id) {
					tooltips = this.propsBlockNode.querySelectorAll('div.bx-soa-tooltip');
					for(i = 0; i < tooltips.length; i++) {
						if(tooltips[i].getAttribute('data-state') == 'opened') {
							this.animateScrollTo(BX.findParent(tooltips[i], {className: 'form-group bx-soa-customer-field'}), 800, 50);
							break;
						}
					}
				} else {
					this.animateScrollTo(this.propsBlockNode, 800, 50);
				}
			}

			if(regionErrors.length) {
				this.showError(this.regionBlockNode, regionErrors);
				BX.addClass(this.regionBlockNode, 'bx-step-error');
			}

			if(propsErrors.length) {
				if(this.activeSectionId !== this.propsBlockNode.id)
					this.showError(this.propsBlockNode, propsErrors);

				BX.addClass(this.propsBlockNode, 'bx-step-error');
			}

			return !(regionErrors.length + propsErrors.length);
		},

		isValidRegionBlock: function() {
			if(!this.options.propertyValidation)
				return [];

			var regionProps = this.orderBlockNode.querySelectorAll('.bx-soa-location-input-container[data-property-id-row]'),
				regionErrors = [],
				id, arProperty, data, i;

			for(i = 0; i < regionProps.length; i++) {
				id = regionProps[i].getAttribute('data-property-id-row');
				arProperty = this.validation.properties[id];
				data = this.getValidationData(arProperty, regionProps[i]);

				regionErrors = regionErrors.concat(this.isValidProperty(data, true));
			}

			return regionErrors;
		},

		isValidPropertiesBlock: function(excludeLocation) {
			if(!this.options.propertyValidation)
				return [];

			var props = this.orderBlockNode.querySelectorAll('.bx-soa-customer-field[data-property-id-row]'),
				propsErrors = [],
				id, propContainer, arProperty, data, i;

			for(i = 0; i < props.length; i++) {
				id = props[i].getAttribute('data-property-id-row');

				if(!!excludeLocation && this.locations[id])
					continue;

				propContainer = props[i].querySelector('.soa-property-container');
				if(propContainer) {
					arProperty = this.validation.properties[id];
					data = this.getValidationData(arProperty, propContainer);
					propsErrors = propsErrors.concat(this.isValidProperty(data, true));
				}
			}

			return propsErrors;
		},

		isValidProperty: function(data, fieldName) {
			var propErrors = [], inputErrors, i;

			if(!data || !data.inputs)
				return propErrors;

			for(i = 0; i < data.inputs.length; i++) {
				inputErrors = data.func(data.inputs[i], !!fieldName);
				if(inputErrors.length)
					propErrors[i] = inputErrors.join('<br />');
			}

			this.showValidationResult(data.inputs, propErrors);

			return propErrors;
		},

		bindValidation: function(id, propContainer) {
			if(!this.validation.properties || !this.validation.properties[id])
				return;

			var arProperty = this.validation.properties[id],
				data = this.getValidationData(arProperty, propContainer),
				i, k;

			if(data && data.inputs && data.action) {
				for(i = 0; i < data.inputs.length; i++) {
					if(BX.type.isElementNode(data.inputs[i])) {
						BX.bind(data.inputs[i], data.action, BX.delegate(function() {
							this.isValidProperty(data);
						}, this));
					} else {
						for(k = 0; k < data.inputs[i].length; k++) {
							BX.bind(data.inputs[i][k], data.action, BX.delegate(function() {
								this.isValidProperty(data);
							}, this));
						}
					}
				}
			}
		},

		getValidationData: function(arProperty, propContainer) {
			if(!arProperty || !propContainer)
				return;

			var data = {}, inputs;

			switch(arProperty.TYPE) {
				case 'STRING':
					data.action = 'change';
					data.func = BX.delegate(function(input, fieldName) {
						return this.validateString(input, arProperty, fieldName);
					}, this);

					inputs = propContainer.querySelectorAll('input[type=text]');
					if(inputs.length) {
						data.inputs = inputs;
						break;
					}
					inputs = propContainer.querySelectorAll('textarea');
					if(inputs.length)
						data.inputs = inputs;
					break;
				case 'LOCATION':
					data.func = BX.delegate(function(input, fieldName) {
						return this.validateLocation(input, arProperty, fieldName);
					}, this);

					inputs = propContainer.querySelectorAll('input.bx-ui-sls-fake[type=text]');
					if(inputs.length) {
						data.inputs = inputs;
						data.action = 'keyup';
						break;
					}
					inputs = propContainer.querySelectorAll('div.bx-ui-slst-pool');
					if(inputs.length) {
						data.inputs = inputs;
					}
					break;
				case 'Y/N':
					data.inputs = propContainer.querySelectorAll('input[type=checkbox]');
					data.action = 'change';
					data.func = BX.delegate(function(input, fieldName) {
						return this.validateCheckbox(input, arProperty, fieldName);
					}, this);
					break;
				case 'NUMBER':
					data.inputs = propContainer.querySelectorAll('input[type=text]');
					data.action = 'blur';
					data.func = BX.delegate(function(input, fieldName) {
						return this.validateNumber(input, arProperty, fieldName);
					}, this);
					break;
				case 'ENUM':
					inputs = propContainer.querySelectorAll('input[type=radio]');
					if(!inputs.length)
						inputs = propContainer.querySelectorAll('input[type=checkbox]');

					if(inputs.length) {
						data.inputs = [inputs];
						data.action = 'change';
						data.func = BX.delegate(function(input, fieldName) {
							return this.validateEnum(input, arProperty, fieldName);
						}, this);
						break;
					}

					inputs = propContainer.querySelectorAll('option');
					if(inputs.length) {
						data.inputs = [inputs];
						data.action = 'click';
						data.func = BX.delegate(function(input, fieldName) {
							return this.validateSelect(input, arProperty, fieldName);
						}, this);
					}
					break;
				case 'FILE':
					data.inputs = propContainer.querySelectorAll('input[type=file]');
					data.action = 'change';
					data.func = BX.delegate(function(input, fieldName) {
						return this.validateFile(input, arProperty, fieldName);
					}, this);
					break;
				case 'DATE':
					data.inputs = propContainer.querySelectorAll('input[type=text]');
					data.action = 'change';
					data.func = BX.delegate(function(input, fieldName) {
						return this.validateDate(input, arProperty, fieldName);
					}, this);
					break;
			}

			return data;
		},

		showErrorTooltip: function(tooltipId, targetNode, text) {
			if(!tooltipId || !targetNode || !text)
				return;

			var tooltip = BX('tooltip-' + tooltipId),
				quickLocation;

			text = this.uniqueText(text, '<br />');

			if(!tooltip) {
				tooltip = BX.create('DIV', {
					props: {
						id: 'tooltip-' + tooltipId,
						className: 'bx-soa-tooltip alert alert-error'
					}
				});

				quickLocation = targetNode.parentNode.querySelector('div.quick-locations');
				if(quickLocation)
					targetNode = quickLocation;

				BX.insertAfter(tooltip, targetNode);
			}

			tooltip.innerHTML = text;

			if(tooltip.getAttribute('data-state') != 'opened') {
				tooltip.setAttribute('data-state', 'opened');
				tooltip.style.opacity = 0;
				tooltip.style.display = 'block';

				new BX.easing({
					duration: 150,
					start: {opacity: 0},
					finish: {opacity: 100},
					transition: BX.easing.transitions.quad,
					step: function(state) {
						tooltip.style.opacity = state.opacity / 100;
					}
				}).animate();
			}
		},

		closeErrorTooltip: function(tooltipId) {
			var tooltip = BX('tooltip-' + tooltipId);
			if(tooltip) {
				tooltip.setAttribute('data-state', 'closed');

				new BX.easing({
					duration: 150,
					start: {opacity: 100},
					finish: {opacity: 0},
					transition: BX.easing.transitions.quad,
					step: function(state) {
						tooltip.style.opacity = state.opacity / 100;
					},
					complete: function() {
						tooltip.style.display = 'none';
					}
				}).animate();
			}
		},

		showValidationResult: function(inputs, errors) {
			if(!inputs || !inputs.length || !errors)
				return;

			var input0 = BX.type.isElementNode(inputs[0]) ? inputs[0] : inputs[0][0],
				formGroup = BX.findParent(input0, {tagName: 'DIV', className: 'form-group'}),
				label = formGroup.querySelector('.bx-soa-label'),
				tooltipId, inputDiv, i;

			if(label)
				tooltipId = label.getAttribute('data-id');

			for(i = 0; i < inputs.length; i++) {
				inputDiv = BX.findParent(inputs[i], {tagName: 'DIV', className: 'form-group'});
				if(errors[i] && errors[i].length)
					BX.addClass(inputDiv, 'has-error');
				else
					BX.removeClass(inputDiv, 'has-error');
			}

			if(errors.length)
				this.showErrorTooltip(tooltipId, label, errors.join('<br />'));
			else
				this.closeErrorTooltip(tooltipId);
		},

		validateString: function(input, arProperty, fieldName) {
			if(!input || !arProperty)
				return [];

			var value = input.value,
				errors = [],
				name = BX.util.htmlspecialchars(arProperty.NAME),
				field = !!fieldName ? BX.message('SOA_FIELD') + ' "' + name + '"' : BX.message('SOA_FIELD'),
				re;

			if(arProperty.MULTIPLE === 'Y')
				return errors;

			if(arProperty.REQUIRED === 'Y' && value.length === 0)
				errors.push(field + ' ' + BX.message('SOA_REQUIRED'));

			if(value.length) {
				if(arProperty.MINLENGTH && arProperty.MINLENGTH > value.length)
					errors.push(BX.message('SOA_MIN_LENGTH') + ' "' + name + '" ' + BX.message('SOA_LESS') + ' ' + arProperty.MINLENGTH + ' ' + BX.message('SOA_SYMBOLS'));

				if(arProperty.MAXLENGTH && arProperty.MAXLENGTH < value.length)
					errors.push(BX.message('SOA_MAX_LENGTH') + ' "' + name + '" ' + BX.message('SOA_MORE') + ' ' + arProperty.MAXLENGTH + ' ' + BX.message('SOA_SYMBOLS'));

				if(arProperty.IS_EMAIL === 'Y') {
					input.value = value = BX.util.trim(value);
					if(value.length) {
						re = /^(([^<>()[\]\.,;:\s@\"]+(\.[^<>()[\]\.,;:\s@\"]+)*)|(\".+\"))@(([^<>()[\]\.,;:\s@\"]+\.)+[^<>()[\]\.,;:\s@\"]{2,})$/i;
						if(!re.test(value)) {
							errors.push(BX.message('SOA_INVALID_EMAIL'));
						}
					}
				}

				if(value.length > 0 && arProperty.PATTERN && arProperty.PATTERN.length) {
					re = new RegExp(arProperty.PATTERN);
					if(!re.test(value))
						errors.push(field + ' ' + BX.message('SOA_INVALID_PATTERN'));
				}
				
				if(arProperty.IS_PHONE === 'Y' && !!this.params.PHONE_MASK) {
					if(this.iti[arProperty.ID].getNumber() != '' && !this.iti[arProperty.ID].isValidNumber())
						errors.push(BX.message('SOA_INVALID_PHONE'));
				}
			}

			return errors;
		},

		validateLocation: function(input, arProperty, fieldName) {
			if(!input || !arProperty)
				return [];

			var parent = BX.findParent(input, {tagName: 'DIV', className: 'form-group'}),
				value = this.getLocationString(parent),
				errors = [],
				field = !!fieldName ? BX.message('SOA_FIELD') + ' "' + BX.util.htmlspecialchars(arProperty.NAME) + '"' : BX.message('SOA_FIELD');

			if(arProperty.MULTIPLE == 'Y' && arProperty.IS_LOCATION !== 'Y')
				return errors;

			if(arProperty.REQUIRED == 'Y' && (value.length == 0 || value == BX.message('SOA_NOT_SPECIFIED')))
				errors.push(field + ' ' + BX.message('SOA_REQUIRED'));

			return errors;
		},

		validateCheckbox: function(input, arProperty, fieldName) {
			if(!input || !arProperty)
				return [];

			var errors = [],
				field = !!fieldName ? BX.message('SOA_FIELD') + ' "' + BX.util.htmlspecialchars(arProperty.NAME) + '"' : BX.message('SOA_FIELD');

			if(arProperty.MULTIPLE == 'Y')
				return errors;

			if(arProperty.REQUIRED == 'Y' && !input.checked)
				errors.push(field + ' ' + BX.message('SOA_REQUIRED'));

			return errors;
		},

		validateNumber: function(input, arProperty, fieldName) {
			if(!input || !arProperty)
				return [];

			var value = input.value,
				errors = [],
				name = BX.util.htmlspecialchars(arProperty.NAME),
				field = !!fieldName ? BX.message('SOA_FIELD') + ' "' + name + '"' : BX.message('SOA_FIELD'),
				num, del;

			if(arProperty.MULTIPLE == 'Y')
				return errors;

			if(arProperty.REQUIRED == 'Y' && value.length == 0)
				errors.push(field + ' ' + BX.message('SOA_REQUIRED'));

			if(value.length) {
				if(!/[0-9]|\./.test(value))
					errors.push(field + ' ' + BX.message('SOA_NOT_NUMERIC'));

				if(arProperty.MIN && parseFloat(arProperty.MIN) > parseFloat(value))
					errors.push(BX.message('SOA_MIN_VALUE') + ' "' + name + '" ' + parseFloat(arProperty.MIN));

				if(arProperty.MAX && parseFloat(arProperty.MAX) < parseFloat(value))
					errors.push(BX.message('SOA_MAX_VALUE') + ' "' + name + '" ' + parseFloat(arProperty.MAX));

				if(arProperty.STEP && parseFloat(arProperty.STEP) > 0) {
					num = Math.abs(parseFloat(value) - (arProperty.MIN && parseFloat(arProperty.MIN) > 0 ? parseFloat(arProperty.MIN) : 0));
					del = (num / parseFloat(arProperty.STEP)).toPrecision(12);
					if(del != parseInt(del))
						errors.push(field + ' ' + BX.message('SOA_NUM_STEP') + ' ' + arProperty.STEP);
				}
			}

			return errors;
		},

		validateEnum: function(inputs, arProperty, fieldName) {
			if(!inputs || !arProperty)
				return [];

			var values = [], errors = [], i,
				field = !!fieldName ? BX.message('SOA_FIELD') + ' "' + BX.util.htmlspecialchars(arProperty.NAME) + '"' : BX.message('SOA_FIELD');

			if(arProperty.MULTIPLE == 'Y')
				return errors;

			for(i = 0; i < inputs.length; i++)
				if(inputs[i].checked || inputs[i].selected)
					values.push(i);

			if(arProperty.REQUIRED == 'Y' && values.length == 0)
				errors.push(field + ' ' + BX.message('SOA_REQUIRED'));

			return errors;
		},

		validateSelect: function(inputs, arProperty, fieldName) {
			if(!inputs || !arProperty)
				return [];

			var values = [], errors = [], i,
				field = !!fieldName ? BX.message('SOA_FIELD') + ' "' + BX.util.htmlspecialchars(arProperty.NAME) + '"' : BX.message('SOA_FIELD');

			if(arProperty.MULTIPLE == 'Y')
				return errors;

			for(i = 0; i < inputs.length; i++)
				if(inputs[i].selected)
					values.push(i);

			if(arProperty.REQUIRED == 'Y' && values.length == 0)
				errors.push(field + ' ' + BX.message('SOA_REQUIRED'));

			return errors;
		},

		validateFile: function(inputs, arProperty, fieldName) {
			if(!inputs || !arProperty)
				return [];

			var errors = [], i,
				files = inputs.files || [],
				field = !!fieldName ? BX.message('SOA_FIELD') + ' "' + BX.util.htmlspecialchars(arProperty.NAME) + '"' : BX.message('SOA_FIELD'),
				defaultValue = inputs.previousSibling.value,
				file, fileName, splittedName, fileExtension;

			if(arProperty.MULTIPLE == 'Y')
				return errors;

			if(arProperty.REQUIRED == 'Y' && files.length == 0 && defaultValue == '' && (!arProperty.DEFAULT_VALUE || !arProperty.DEFAULT_VALUE.length)) {
				errors.push(field + ' ' + BX.message('SOA_REQUIRED'));
			} else {
				for(i = 0; i < files.length; i++) {
					file = files[i];
					fileName = BX.util.htmlspecialchars(file.name);
					splittedName = file.name.split('.');
					fileExtension = splittedName.length > 1 ? splittedName[splittedName.length - 1].toLowerCase() : '';

					if(arProperty.ACCEPT.length > 0 && (fileExtension.length == 0 || arProperty.ACCEPT.indexOf(fileExtension) == '-1'))
						errors.push(BX.message('SOA_BAD_EXTENSION') + ' "' + fileName + '" (' + BX.util.htmlspecialchars(arProperty.ACCEPT) + ')');

					if(file.size > parseInt(arProperty.MAXSIZE))
						errors.push(BX.message('SOA_MAX_SIZE') + ' "' + fileName + '" (' + this.getSizeString(arProperty.MAXSIZE, 1) + ')');
				}
			}

			return errors;
		},

		validateDate: function(input, arProperty, fieldName) {
			if(!input || !arProperty)
				return [];

			var value = input.value,
				errors = [],
				name = BX.util.htmlspecialchars(arProperty.NAME),
				field = !!fieldName ? BX.message('SOA_FIELD') + ' "' + name + '"' : BX.message('SOA_FIELD');

			if(arProperty.MULTIPLE == 'Y')
				return errors;

			if(arProperty.REQUIRED == 'Y' && value.length == 0)
				errors.push(field + ' ' + BX.message('SOA_REQUIRED'));

			return errors;
		},

		editPropsMap: function(propsNode) {
			var propsMapContainer = BX.create('DIV', {props: {className: 'form-group'}, style: {width: '100%'}}),
				map = BX.create('DIV', {props: {id: 'propsMap'}, style: {width: '100%'}});

			propsMapContainer.appendChild(map);
			propsNode.appendChild(propsMapContainer);
		},

		editPropsComment: function(propsNode) {
			var label, input, div;
			
			label = BX.create('DIV', {
				attrs: {'data-id': 'orderDescription'},
				props: {className: 'bx-soa-label'},
				html: this.params.MESS_ORDER_DESC
			});
			input = BX.create('TEXTAREA', {
				props: {
					id: 'orderDescription',
					cols: '4',
					className: 'form-control bx-soa-customer-textarea bx-ios-fix',
					name: 'ORDER_DESCRIPTION'
				},
				text: this.result.ORDER_DESCRIPTION ? this.result.ORDER_DESCRIPTION : ''
			});
			div = BX.create('DIV', {
				props: {className: 'form-group bx-soa-customer-field'},
				children: [label, input]
			});
			
			propsNode.appendChild(div);
		},

		editTotalBlock: function() {
			if(!this.totalInfoBlockNode || !this.result.TOTAL)
				return;

			var total = this.result.TOTAL,
				priceHtml, params = {},
				valFormatted, i,
				curDelivery, deliveryError, deliveryValue,
				showOrderButton = this.params.SHOW_TOTAL_ORDER_BUTTON === 'Y';

			BX.cleanNode(this.totalInfoBlockNode);

			if(parseFloat(total.ORDER_PRICE) === 0) {
				priceHtml = this.params.MESS_PRICE_FREE;
				params.free = true;
			} else {
				priceHtml = total.ORDER_PRICE_FORMATED;
			}

			if(this.options.showPriceWithoutDiscount) {
				priceHtml += '<span class="bx-price-old">' + total.PRICE_WITHOUT_DISCOUNT + '</span>';
			}

			if(this.options.showDiscountPrice) {
				priceHtml += '<span class="bx-price-discount">' + this.params.MESS_ECONOMY + ' ' + total.DISCOUNT_PRICE_FORMATED + '</span>';
			}

			this.totalInfoBlockNode.appendChild(this.createTotalUnit(BX.message('SOA_SUM_SUMMARY'), priceHtml, params));

			if(this.options.showOrderWeight) {
				this.totalInfoBlockNode.appendChild(this.createTotalUnit(BX.message('SOA_SUM_WEIGHT_SUM'), total.ORDER_WEIGHT_FORMATED));
			}

			if(this.options.showTaxList) {
				for(i = 0; i < total.TAX_LIST.length; i++) {
					valFormatted = total.TAX_LIST[i].VALUE_MONEY_FORMATED || '';
					this.totalInfoBlockNode.appendChild(
						this.createTotalUnit(
							total.TAX_LIST[i].NAME + (!!total.TAX_LIST[i].VALUE_FORMATED ? ' ' + total.TAX_LIST[i].VALUE_FORMATED : '') + ':',
							valFormatted
						)
					);
				}
			}

			params = {};
			curDelivery = this.getSelectedDelivery();
			deliveryError = curDelivery && curDelivery.CALCULATE_ERRORS && curDelivery.CALCULATE_ERRORS.length;

			if(deliveryError) {
				deliveryValue = BX.message('SOA_NOT_CALCULATED');
				params.error = deliveryError;
			} else {
				if(parseFloat(total.DELIVERY_PRICE) === 0) {
					deliveryValue = this.params.MESS_PRICE_FREE;
					params.free = true;
				} else {
					deliveryValue = total.DELIVERY_PRICE_FORMATED;
				}

				if(curDelivery && typeof curDelivery.DELIVERY_DISCOUNT_PRICE !== 'undefined' && parseFloat(curDelivery.PRICE) > parseFloat(curDelivery.DELIVERY_DISCOUNT_PRICE)) {
					deliveryValue += '<span class="bx-price-old">' + curDelivery.PRICE_FORMATED + '</span>';
				}
			}

			if(this.result.DELIVERY.length) {
				this.totalInfoBlockNode.appendChild(this.createTotalUnit(BX.message('SOA_SUM_DELIVERY'), deliveryValue, params));
			}
			
			if(this.options.showPayedFromInnerBudget) {
				this.totalInfoBlockNode.appendChild(this.createTotalUnit(BX.message('SOA_SUM_IT'), total.ORDER_TOTAL_PRICE_FORMATED));
				this.totalInfoBlockNode.appendChild(this.createTotalUnit(BX.message('SOA_SUM_PAYED'), total.PAYED_FROM_ACCOUNT_FORMATED));
				this.totalInfoBlockNode.appendChild(this.createTotalUnit(BX.message('SOA_SUM_LEFT_TO_PAY'), total.ORDER_TOTAL_LEFT_TO_PAY_FORMATED, {total: true}));
			} else {
				this.totalInfoBlockNode.appendChild(this.createTotalUnit(BX.message('SOA_SUM_IT'), total.ORDER_TOTAL_PRICE_FORMATED, {total: true}));
			}

			if(parseFloat(total.PAY_SYSTEM_PRICE) >= 0 && this.result.DELIVERY.length) {
				this.totalInfoBlockNode.appendChild(this.createTotalUnit(BX.message('SOA_PAYSYSTEM_PRICE'), '~' + total.PAY_SYSTEM_PRICE_FORMATTED));
			}

			if(!this.result.SHOW_AUTH) {
				this.totalInfoBlockNode.appendChild(
					BX.create('DIV', {
						props: {className: 'bx-soa-cart-total-button-container' + (!showOrderButton ? ' visible-xs visible-sm' : '')},
						children: [
							BX.create('A', {
								props: {
									href: 'javascript:void(0)',
									className: 'btn btn-buy btn-order-save'
								},
								html: '<span>' + this.params.MESS_ORDER + '</span>',
								events: {
									click: BX.proxy(this.clickOrderSaveAction, this)
								}
							})

						]
					})
				);
			}

			this.editMobileTotalBlock();
		},

		editMobileTotalBlock: function() {
			if(this.result.SHOW_AUTH)
				BX.removeClass(this.mobileTotalBlockNode, 'visible-xs visible-sm');
			else
				BX.addClass(this.mobileTotalBlockNode, 'visible-xs visible-sm');

			BX.cleanNode(this.mobileTotalBlockNode);
			this.mobileTotalBlockNode.appendChild(this.totalInfoBlockNode.cloneNode(true));
			BX.bind(this.mobileTotalBlockNode.querySelector('a.bx-soa-price-not-calc'), 'click', BX.delegate(function() {
				this.animateScrollTo(this.deliveryBlockNode);
			}, this));
			BX.bind(this.mobileTotalBlockNode.querySelector('a.btn-order-save'), 'click', BX.proxy(this.clickOrderSaveAction, this));
		},

		createTotalUnit: function(name, value, params) {
			var totalValue, 
				className = 'bx-soa-cart-total-line';

			name = name || '';
			value = value || '';
			params = params || {};

			if(params.error) {
				totalValue = [BX.create('A', {
					props: {
						className: 'bx-soa-price-not-calc',
						href: 'javascript:void(0)'
					},
					html: value,
					events: {
						click: BX.delegate(function(){
							this.animateScrollTo(this.deliveryBlockNode);
						}, this)
					}
				})];
			} else if(params.free) {
				totalValue = [BX.create('SPAN', {
					props: {className: 'bx-soa-price-free'},
					html: value
				})];
			} else {
				totalValue = [value];
			}

			if(params.total) {
				className += ' bx-soa-cart-total-line-total';
			}
			
			return BX.create('DIV', {
				props: {className: className},
				children: [
					BX.create('SPAN', {props: {className: 'bx-soa-cart-t'}, text: name}),
					BX.create('SPAN', {
						props: {
							className: 'bx-soa-cart-d' + (!!params.total && this.options.totalPriceChanged ? ' bx-soa-changeCostSign' : '')
						},
						children: totalValue
					})
				]
			});
		},

		basketBlockScrollCheckEvent: function(e) {
			var target = e.target || e.srcElement,
				scrollLeft = target.scrollLeft,
				scrollRight = target.scrollWidth - (scrollLeft + target.clientWidth),
				parent = target.parentNode;

			if(scrollLeft == 0)
				BX.removeClass(parent, 'bx-soa-table-fade-left');
			else
				BX.addClass(parent, 'bx-soa-table-fade-left');

			if(scrollRight == 0)
				BX.removeClass(parent, 'bx-soa-table-fade-right');
			else
				BX.addClass(parent, 'bx-soa-table-fade-right');
		},

		basketBlockScrollCheck: function() {
			var scrollableNodes = this.orderBlockNode.querySelectorAll('div.bx-soa-table-fade'),
				parentNode, parentWidth, tableNode, tableWidth,
				i, scrollNode, scrollLeft, scrollRight, scrollable = false;

			for(i = 0; i < scrollableNodes.length; i++) {
				parentNode = scrollableNodes[i];
				tableNode = parentNode.querySelector('div.bx-soa-item-table');
				parentWidth = parentNode.clientWidth;
				tableWidth = tableNode.clientWidth || 0;
				scrollable = scrollable || tableWidth > parentWidth;

				if(scrollable) {
					scrollNode = BX.firstChild(parentNode);
					scrollLeft = scrollNode.scrollLeft;
					scrollRight = scrollNode.scrollWidth - (scrollLeft + scrollNode.clientWidth);

					if(scrollLeft == 0)
						BX.removeClass(parentNode, 'bx-soa-table-fade-left');
					else
						BX.addClass(parentNode, 'bx-soa-table-fade-left');

					if(scrollRight == 0)
						BX.removeClass(parentNode, 'bx-soa-table-fade-right');
					else
						BX.addClass(parentNode, 'bx-soa-table-fade-right');

					if(scrollLeft == 0 && scrollRight == 0)
						BX.addClass(parentNode, 'bx-soa-table-fade-right');
				} else
					BX.removeClass(parentNode, 'bx-soa-table-fade-left bx-soa-table-fade-right');
			}
		},

		totalBlockScrollCheck: function() {
			if(!this.totalInfoBlockNode || !this.totalGhostBlockNode)
				return;

			var scrollTop = BX.GetWindowScrollPos().scrollTop,
				ghostTop = BX.pos(this.totalGhostBlockNode).top,
				ghostBottom = BX.pos(this.orderBlockNode).bottom,
				width,
				topPanel = document.querySelector('.top-panel'),
				topPanelHeight = 0;

			if(!!topPanel && !!BX.hasClass(topPanel, 'fixed'))
				topPanelHeight = topPanel.offsetHeight;

			if(ghostBottom - this.totalBlockNode.offsetHeight < scrollTop + 20)
				BX.addClass(this.totalInfoBlockNode, 'bx-soa-cart-total-bottom');
			else
				BX.removeClass(this.totalInfoBlockNode, 'bx-soa-cart-total-bottom');

			if((scrollTop + topPanelHeight > ghostTop) && !BX.hasClass(this.totalInfoBlockNode, 'bx-soa-cart-total-fixed')) {
				width = this.totalInfoBlockNode.offsetWidth;
				BX.addClass(this.totalInfoBlockNode, 'bx-soa-cart-total-fixed');
				this.totalGhostBlockNode.style.paddingTop = this.totalInfoBlockNode.offsetHeight + 'px';
				this.totalInfoBlockNode.style.width = width + 'px';
			} else if((scrollTop + topPanelHeight < ghostTop) && BX.hasClass(this.totalInfoBlockNode, 'bx-soa-cart-total-fixed')) {
				BX.removeClass(this.totalInfoBlockNode, 'bx-soa-cart-total-fixed');
				this.totalGhostBlockNode.style.paddingTop = 0;
				this.totalInfoBlockNode.style.width = '';
			}
		},

		totalBlockResizeCheck: function() {
			if(!this.totalInfoBlockNode || !this.totalGhostBlockNode)
				return;

			if(BX.hasClass(this.totalInfoBlockNode, 'bx-soa-cart-total-fixed'))
				this.totalInfoBlockNode.style.width = this.totalGhostBlockNode.offsetWidth + 'px';
		},
			
		setAnalyticsDataLayer: function(action, id) {
			if(!this.params.DATA_LAYER_NAME)
				return;

			var info, i;
			var products = [],
				dataVariant, item;

			for(i in this.result.GRID.ROWS) {
				if(this.result.GRID.ROWS.hasOwnProperty(i)) {
					item = this.result.GRID.ROWS[i];
					dataVariant = [];

					for(i = 0; i < item.data.PROPS.length; i++) {
						dataVariant.push(item.data.PROPS[i].VALUE);
					}

					products.push({
						'id': item.data.PRODUCT_ID,
						'name': item.data.NAME,
						'price': item.data.PRICE,
						'brand': (item.data[this.params.BRAND_PROPERTY + '_VALUE'] || '').split(', ').join('/'),
						'variant': dataVariant.join('/'),
						'quantity': item.data.QUANTITY
					});
				}
			}

			switch(action) {
				case 'checkout':
					info = {
						'event': 'checkout',
						'ecommerce': {
							'checkout': {
								'products': products
							}
						}
					};
					break;
				case 'purchase':
					info = {
						'event': 'purchase',
						'ecommerce': {
							'purchase': {
								'actionField': {
									'id': id,
									'revenue': this.result.TOTAL.ORDER_TOTAL_PRICE,
									'tax': this.result.TOTAL.TAX_PRICE,
									'shipping': this.result.TOTAL.DELIVERY_PRICE
								},
								'products': products
							}
						}
					};
					break;
			}

			window[this.params.DATA_LAYER_NAME] = window[this.params.DATA_LAYER_NAME] || [];
			window[this.params.DATA_LAYER_NAME].push(info);
		},

		isOrderSaveAllowed: function() {
			return this.orderSaveAllowed === true;
		},

		allowOrderSave: function() {
			this.orderSaveAllowed = true;
		},

		disallowOrderSave: function() {
			this.orderSaveAllowed = false;
		},

		initUserConsent: function() {
			BX.ready(BX.delegate(function() {
				this.userConsentControl = BX.UserConsent && BX.UserConsent.load(this.orderBlockNode);
				if(this.userConsentControl) {
					BX.addCustomEvent(this.userConsentControl, BX.UserConsent.events.save, BX.proxy(this.doSaveAction, this));
					BX.addCustomEvent(this.userConsentControl, BX.UserConsent.events.refused, BX.proxy(this.disallowOrderSave, this));
					BX.bind(this.userConsentControl.inputNode, 'change', BX.proxy(function() {
						if(BX.UserConsent.clearConsentError) {
							BX.UserConsent.clearConsentError(this.userConsentControl);
						}
					}, this));
				}
			}, this));
		}
	};
})();