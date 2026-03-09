import React, { useEffect, useState, useCallback } from 'react';
import { db, auth } from '../firebase';
import { collection, getDocs, doc, getDoc} from 'firebase/firestore';
import '../style/Orders.css';
import ImageModal from '../components/ImageModal';
import axios from 'axios';
import { Link } from 'react-router-dom';
import JSZip from "jszip";
import { saveAs } from "file-saver";
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';

const ConfirmOrdersTable = () => {
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [selectedBrand, setSelectedBrand] = useState('all');
    const [selectedProduct, setSelectedProduct] = useState('all');
    const [printSideFilter, setPrintSideFilter] = useState('all');
    const [sortBySize, setSortBySize] = useState('none');
    const [orderType, setOrderType] = useState('all');
    const [uniqueSizes, setUniqueSizes] = useState([]);
    const [modalOpen, setModalOpen] = useState(false);
    const [currentImage, setCurrentImage] = useState('');
    const [selectedDate, setSelectedDate] = useState("");
    const [hiddenOrders, setHiddenOrders] = useState([]);
    const [selectedPrintMethod, setSelectedPrintMethod] = useState('all');  // New state for print method filter
    const [selectedOrders, setSelectedOrders] = useState([]);
    const [brandingDetails, setBrandingDetails] = useState([]);
    const [shippingStates, setShippingStates] = useState({});
    const [selectedGSM, setSelectedGSM] = useState('all');
    const [isBulkShipping, setIsBulkShipping] = useState(false);
    const [bulkProgress, setBulkProgress] = useState({ current: 0, total: 0 });
    const [bulkResults, setBulkResults] = useState(null);
    const [isDownloading, setIsDownloading] = useState(false);
    const [packagingSettings, setPackagingSettings] = useState({});
    const [loadingProgress, setLoadingProgress] = useState(0);
    // Add with your other useState declarations
const [downloadProgress, setDownloadProgress] = useState({ current: 0, total: 0 });
const [downloadJobId, setDownloadJobId] = useState(null);
const [precacheStatus, setPrecacheStatus] = useState({ ready: 0, total: 0 });
const [precacheStats, setPrecacheStats] = useState({ done: 0, processing: 0, queueLength: 0 });
const [masterZip, setMasterZip] = useState({ status: 'idle', url: null, count: 0 });
    const openModal = (imageSrc) => {
        setCurrentImage(imageSrc);
        setModalOpen(true);
    };

    const closeModal = () => {
        setModalOpen(false);
        setCurrentImage('');
    };

    const getDesignData = (item) => {
        let designData = null;

        if (item.design) designData = item.design;
        else if (item.variant && item.variant.design) designData = item.variant.design;
        else if (item.variantData) designData = item.variantData;
        else return null;

        // Process print method to separate front and back (same as your pickup exception code)
        const printMethod = designData?.printMethod;
        let processedPrintMethod = '';
        let frontPrintMethod = '';
        let backPrintMethod = '';

        if (printMethod) {
            if (typeof printMethod === 'string') {
                processedPrintMethod = printMethod;
                frontPrintMethod = printMethod;
                backPrintMethod = printMethod;
            } else if (typeof printMethod === 'object') {
                const frontMethod = printMethod.front;
                const backMethod = printMethod.back;

                frontPrintMethod = frontMethod || '';
                backPrintMethod = backMethod || '';

                if (frontMethod && backMethod) {
                    processedPrintMethod = `Front: ${frontMethod}, Back: ${backMethod}`;
                } else if (frontMethod) {
                    processedPrintMethod = `Front: ${frontMethod}`;
                } else if (backMethod) {
                    processedPrintMethod = `Back: ${backMethod}`;
                }
            }
        }

        return {
            ...designData,
            // Add the same image mapping logic from your old function
            frontImage: designData.images?.front || '',
            backImage: designData.images?.back || '',
            leftImage: designData.images?.leftSleeve || '',
            rightImage: designData.images?.rightSleeve || '',
            leftHood: designData.images?.leftHood || '',
            rightHood: designData.images?.rightHood || '',



            // Add the design structure mapping
            frontDesign: designData?.frontDesign || {
                frontLeftFull: designData.designImages?.front?.frontLeftFull || '',
                frontRightFull: designData.designImages?.front?.frontRightFull || '',
                frontRightLogo: designData.designImages?.front?.frontRightLogo || '',
                frontLeftLogo: designData.designImages?.front?.frontLeftLogo || '',
            },
            backDesign: designData?.backDesign || {
                backLeftFull: designData.designImages?.back?.backLeftFull || '',
                backRightFull: designData.designImages?.back?.backRightFull || '',
                backBumArea: designData.designImages?.back?.backBumArea || '',
            },
            leftSleeveDesign: designData?.leftSleeveDesign || '',
            rightSleeveDesign: designData?.rightSleeveDesign || '',
            leftHoodDesign: designData?.leftHoodDesign || '',
            rightHoodDesign: designData?.rightHoodDesign || '',

            leftSleeveUpperDesign: designData?.leftSleeveUpperDesign || '',
            leftSleeveLowerDesign: designData?.leftSleeveLowerDesign || '',
            rightSleeveUpperDesign: designData?.rightSleeveUpperDesign || '',
            rightSleeveLowerDesign: designData?.rightSleeveLowerDesign || '',


            // Print method processing
            printMethod: processedPrintMethod,
            frontPrintMethod: frontPrintMethod,
            backPrintMethod: backPrintMethod,
            originalPrintMethod: printMethod,
        };
    };



    const fetchPackagingSettings = async () => {
        try {
            const response = await axios.get('https://ufb-1.onrender.com/api/packaging-branding/all-packaging');
            const packagingData = response.data;

            const settings = {};

            // Process the API response
            packagingData.forEach(item => {
                const brandName = item.brandName;
                // If brand exists in response data, packaging is enabled
                settings[brandName] = {
                    enabled: true,
                    userId: item.userId
                };
            });

            console.log('Packaging settings:', settings); // Debug log
            setPackagingSettings(settings);
        } catch (error) {
            console.error("Error fetching packaging settings:", error);
        }
    };

    useEffect(() => {
        fetchPackagingSettings();
    }, []);

    useEffect(() => {
    const poll = async () => {
        try {
            const [statsRes, masterRes] = await Promise.all([
                axios.get(`${BACKEND}/api/precache-stats`),
                axios.get(`${BACKEND}/api/master-zip-status`)
            ]);
            setPrecacheStats(statsRes.data);
            setMasterZip(masterRes.data);
        } catch (e) {}
    };
    poll();
    const interval = setInterval(poll, 8000);
    return () => clearInterval(interval);
}, []);

    const fetchAllBrandingDetails = async () => {
        try {
            const usersCollection = collection(db, 'users');
            const usersSnapshot = await getDocs(usersCollection);
            const allBrandingDetails = [];

            // Loop through each user and fetch their branding details
            for (const userDoc of usersSnapshot.docs) {
                const userId = userDoc.id;
                const brandingCollection = collection(db, 'users', userId, 'branding');
                const brandingSnapshot = await getDocs(brandingCollection);

                // Collect all branding documents
                brandingSnapshot.forEach(brandingDoc => {
                    const brandingData = brandingDoc.data();
                    allBrandingDetails.push({
                        userId,
                        brandName: userDoc.data().brandName, // Assuming the brand name is stored in the user's document
                        ...brandingData, // Add all branding data
                    });
                });
            }

            setBrandingDetails(allBrandingDetails); // Set the fetched branding data to state
            return allBrandingDetails;
        } catch (error) {
            console.error("Error fetching branding details:", error);
        }
    };

    useEffect(() => {
        fetchAllBrandingDetails(); // Fetch branding details on mount
    }, []);
    

const fetchOrders = useCallback(async () => {
    try {
        setLoading(true);
        setLoadingProgress(0); // Reset progress
        const usersCollection = collection(db, 'users');
        const usersSnapshot = await getDocs(usersCollection);
        
        const allOrders = [];

        // Process users in batches
        const BATCH_SIZE = 5;
        const userDocs = usersSnapshot.docs;
        const totalBatches = Math.ceil(userDocs.length / BATCH_SIZE);

        for (let i = 0; i < userDocs.length; i += BATCH_SIZE) {
            const userBatch = userDocs.slice(i, i + BATCH_SIZE);
            const currentBatch = Math.floor(i / BATCH_SIZE) + 1;

            const userPromises = userBatch.map(async (userDoc) => {
                const userId = userDoc.id;
                const userData = userDoc.data();

                try {
                    // First, get ALL confirmed_orders (no filter)
                    const confirmedOrdersCollection = collection(db, 'users', userId, 'confirmed_orders');
                    const confirmedOrdersSnapshot = await getDocs(confirmedOrdersCollection);

                    if (confirmedOrdersSnapshot.empty) {
                        return [];
                    }

                    // Filter out shipped orders in JavaScript
                    const nonShippedConfirmedOrders = confirmedOrdersSnapshot.docs.filter(doc => {
                        const data = doc.data();
                        return data.shipping_status !== 'shipped';
                    });

                    if (nonShippedConfirmedOrders.length === 0) {
                        return [];
                    }

                    // Fetch branding details once per user
                    const brandingSnapshot = await getDocs(
                        collection(db, 'users', userId, 'branding')
                    );
                    const brandingDetails = brandingSnapshot.docs.map(doc => ({
                        id: doc.id,
                        userId: userId,
                        ...doc.data(),
                    }));

                    // Fetch specific orders
                    const orderPromises = nonShippedConfirmedOrders.map(async (confirmedDoc) => {
                        const confirmedData = confirmedDoc.data();
                        const orderId = confirmedDoc.id;

                        try {
                            // Fetch specific order document by ID
                            const orderDocRef = doc(db, 'users', userId, 'orders', orderId);
                            const orderDoc = await getDoc(orderDocRef);

                            if (!orderDoc.exists()) {
                                console.log(`Order ${orderId} not found in orders collection`);
                                return null;
                            }

                            const orderData = orderDoc.data();

                            // Skip if not confirmed
                            if (orderData.status !== 'confirmed') {
                                return null;
                            }

                            const order_items = orderData.order_items ?? [];
                            const lineItemsWithDesigns = order_items.map((item) => {
                                const designData = getDesignData(item);
                                if (!designData) return null;
                                return {
                                    ...item,
                                    design: designData,
                                };
                            });

                            const validItems = lineItemsWithDesigns.filter(item => item !== null);
                            if (validItems.length === 0) {
                                return null;
                            }

                            return {
                                id: orderId,
                                userId,
                                brandName: userData.brandName || 'Unknown Brand',
                                neckLabels: userData.neckLabels || false,
                                phoneNumber: userData.phoneNumber || 'N/A',
                                user: userData.uid || 'Unknown Domain',
                                brandingDetails,
                                shipping_status: confirmedData.shipping_status || 'pending',
                                shipment_id: confirmedData.shipment_id || null,
                                timestamp: confirmedData.updatedAt || confirmedData.createdAt,
                                labelUrl: confirmedData.labelUrl || null,
                                confirmedOrderInfo: confirmedData.info,
                                confirmedOrderMessage: confirmedData.message,
                                confirmedOrderResult: confirmedData.result,
                                shopData: confirmedData.shop_data,
                                ...orderData,
                                order_id: confirmedData.data?.order_id || confirmedData.order_id,
                                order_items: validItems,
                            };
                        } catch (orderError) {
                            console.error(`Error fetching order ${orderId}:`, orderError);
                            return null;
                        }
                    });

                    const userOrders = await Promise.all(orderPromises);
                    return userOrders.filter(order => order !== null);
                } catch (userError) {
                    console.error(`Error processing user ${userId}:`, userError);
                    return [];
                }
            });

            const batchResults = await Promise.all(userPromises);
            allOrders.push(...batchResults.flat());

            // Update progress
            const progress = Math.round((currentBatch / totalBatches) * 100);
            setLoadingProgress(progress);

            console.log(`✅ Batch ${currentBatch}/${totalBatches} complete. Total: ${allOrders.length} orders (${progress}%)`);
        }

        // Sort by timestamp (newest first)
        allOrders.sort((a, b) => {
            const aTime = a.timestamp?.seconds ? a.timestamp.seconds * 1000 : new Date(a.timestamp).getTime();
            const bTime = b.timestamp?.seconds ? b.timestamp.seconds * 1000 : new Date(b.timestamp).getTime();
            return bTime - aTime;
        });

        console.log(`✅ Successfully loaded ${allOrders.length} confirmed orders`);
        setOrders(allOrders);
        // After setOrders(allOrders), before the pre-cache block:
const allBrandingDetails = await fetchAllBrandingDetails();

        // Fire-and-forget pre-cache — never await, never block UI
try {
    const ordersPayload = allOrders.map(order => ({
        orderId: order.id,
        files: buildFileList(
            allOrders,
            [order.id],
            allBrandingDetails,  // NOTE: see below
            getSizeFromSKU
        )
    }));

    setPrecacheStatus({ ready: 0, total: allOrders.length });

    axios.post('http://localhost:8080/api/queue-precache', {
        orders: ordersPayload
    }).then(res => {
        console.log(`📥 Queued ${res.data.queued} orders for pre-cache`);
    }).catch(err => {
        console.warn('Pre-cache queue failed (non-critical):', err.message);
    });
} catch (err) {
    console.warn('Pre-cache build failed (non-critical):', err.message);
}

    } catch (error) {
        console.error("❌ Error fetching orders:", error);
        console.error("Error details:", error.message);

        if (error.code === 'permission-denied') {
            alert(`Failed to fetch orders: Insufficient Permissions.\n\nYour email (${auth.currentUser?.email}) is NOT authorized in Firestore Rules.\nUpdating Login.jsx is not enough; you must update Firestore Security Rules in the Firebase Console.`);
        } else {
            alert(`Failed to fetch orders: ${error.message}\n\nCheck console for more details.`);
        }
    } finally {
        setLoading(false);
        setLoadingProgress(0);
    }
}, []);

useEffect(() => {
    fetchOrders(); 
}, [fetchOrders]);


    const handleShipNow = useCallback(async (orderId, brandName, phoneNumber, user, order_id) => {
        if (!order_id) {
            console.error('Order ID is required but not provided');
            alert('Error: Order ID is missing');
            return;
        }

        console.log('Sending order_id to backend:', order_id);
        console.log('Sending reference_id to backend:', orderId);

        setShippingStates(prev => ({
            ...prev,
            [orderId]: { isLoading: true, error: null }
        }));

        try {
            console.log("Looking for order with reference ID:", orderId);
            console.log("Order ID being sent to backend:", order_id);

            // Find order by reference ID
            const order = orders.find(o => o.id === orderId);

            if (!order) {
                console.error('Order not found with reference ID:', orderId);
                alert('Error: Order not found');
                return;
            }

            const shippingPreference = order.shippingPreference || 'Surface'; // Default to Surface if not specified
            const weight = order.weight || 0.5;

            console.log("Shipping Preference:", shippingPreference);

            console.log('Making API call with payload:', {
                brandName,
                phoneNumber,
                user,
                order_id, // The confirmed order ID
                reference_id: orderId, // The original order ID
                shippingPreference,
                weight
            });

            // Updated API call without order_id in URL
            const response = await axios.post(`http://localhost:8080/api/shipmozo-meclothing`, {
                brandName,
                phoneNumber,
                user, // Pass the userId
                order_id, // The confirmed order ID from the confirmed_orders collection
                reference_id: orderId,
                shippingPreference,
                weight
            });

            if (response.data && response.status === 200) {

                removeShippedOrderFromState(orderId);

                setShippingStates(prev => ({
                    ...prev,
                    [orderId]: {
                        isLoading: false,
                        error: null,
                        success: true,
                        message: response.data.message
                    }
                }));

                setTimeout(() => {
                    setShippingStates(prev => ({
                        ...prev,
                        [orderId]: { ...prev[orderId], success: false, message: null }
                    }));
                }, 5000);

                alert(response.data.message);
            } else {
                alert('Shipping API returned an error.');
            }

        } catch (err) {
            console.error('Error in handleShipNow:', err.message);
            console.error('Full error object:', err);
            alert('Error processing shipment: ' + err.message);

            setShippingStates(prev => ({
                ...prev,
                [orderId]: {
                    isLoading: false,
                    error: err.response?.data?.error || err.message || 'Unknown error occurred',
                    details: err.response?.data?.details
                }
            }));

            // Clear error message after 10 seconds
            setTimeout(() => {
                setShippingStates(prev => ({
                    ...prev,
                    [orderId]: { ...prev[orderId], error: null, details: null }
                }));
            }, 10000);
        }
    }, [orders, fetchOrders]);



    const handleBulkShipNow = useCallback(async () => {
        if (selectedOrders.length === 0) {
            alert('Please select orders to ship');
            return;
        }

        const confirmBulk = window.confirm(
            `Are you sure you want to ship ${selectedOrders.length} orders?\n\nThis will process all selected orders one by one and may take several minutes.`
        );

        if (!confirmBulk) return;

        setIsBulkShipping(true);
        setBulkProgress({ current: 0, total: selectedOrders.length });
        setBulkResults(null);

        // Get selected orders data
        const selectedOrdersData = orders.filter(order => selectedOrders.includes(order.id));

        const results = [];
        let successCount = 0;
        let failureCount = 0;

        // Process orders one by one
        for (let i = 0; i < selectedOrdersData.length; i++) {
            const order = selectedOrdersData[i];

            // Update progress to show current order being processed
            setBulkProgress({ current: i + 1, total: selectedOrders.length });

            try {
                console.log(`Processing order ${i + 1}/${selectedOrdersData.length}: ${order.id}`);

                const response = await axios.post('http://localhost:8080/api/shipmozo-meclothing', {
                    brandName: order.brandName,
                    phoneNumber: order.phoneNumber,
                    order_id: order.order_id,
                    reference_id: order.id,
                    user: order.user,
                    shippingPreference: order.shippingPreference || 'Surface',
                    weight: order.weight || 0.5 // Add this line
                });

                if (response.data && response.status === 200) {
                    results.push({
                        reference_id: order.id,
                        status: 'success',
                        data: response.data
                    });
                    successCount++;
                    console.log(`✅ Order ${order.id} shipped successfully`);

                    // Remove shipped order from state
                    removeShippedOrderFromState(order.id);
                }

            } catch (error) {
                console.error(`❌ Failed to ship order ${order.id}:`, error.message);
                results.push({
                    reference_id: order.id,
                    status: 'failed',
                    error: error.response?.data?.error || error.message || 'Unknown error occurred'
                });
                failureCount++;
            }

            // Add delay between orders (except for the last one)
            if (i < selectedOrdersData.length - 1) {
                await new Promise(resolve => setTimeout(resolve, 2000));
            }
        }

        // Create summary similar to backend response
        const bulkResultsData = {
            results,
            summary: {
                total: selectedOrdersData.length,
                successful: successCount,
                failed: failureCount,
                successRate: `${((successCount / selectedOrdersData.length) * 100).toFixed(1)}%`
            }
        };

        setBulkResults(bulkResultsData);

        // Show summary alert
        let alertMessage = `Bulk Shipping Results:\n`;
        alertMessage += `Total: ${bulkResultsData.summary.total}\n`;
        alertMessage += `Successful: ${bulkResultsData.summary.successful}\n`;
        alertMessage += `Failed: ${bulkResultsData.summary.failed}\n`;
        alertMessage += `Success Rate: ${bulkResultsData.summary.successRate}\n\n`;

        const failedOrders = results.filter(r => r.status === 'failed');
        if (failedOrders.length > 0) {
            alertMessage += `Failed Orders:\n`;
            failedOrders.forEach(order => {
                alertMessage += `- ${order.reference_id}: ${order.error}\n`;
            });
        }

        alert(alertMessage);

        // Refresh orders to show updated status
        fetchOrders();

        // Reset states
        setIsBulkShipping(false);
        setSelectedOrders([]);
        setBulkProgress({ current: 0, total: 0 });

    }, [selectedOrders, orders, fetchOrders]);


    const BulkResultsDisplay = ({ results, onClose }) => {
        if (!results) return null;

        const { summary, results: orderResults } = results;
        const successfulOrders = orderResults.filter(r => r.status === 'success');
        const failedOrders = orderResults.filter(r => r.status === 'failed');

        return (
            <div style={{
                position: 'fixed',
                top: 0,
                left: 0,
                width: '100%',
                height: '100%',
                backgroundColor: 'rgba(0,0,0,0.5)',
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                zIndex: 1000
            }}>
                <div style={{
                    backgroundColor: 'white',
                    padding: '20px',
                    borderRadius: '8px',
                    maxWidth: '80%',
                    maxHeight: '80%',
                    overflow: 'auto'
                }}>
                    <h3>Bulk Shipping Results</h3>
                    <div style={{ marginBottom: '20px' }}>
                        <p><strong>Total Orders:</strong> {summary.total}</p>
                        <p><strong>Successful:</strong> <span style={{ color: 'green' }}>{summary.successful}</span></p>
                        <p><strong>Failed:</strong> <span style={{ color: 'red' }}>{summary.failed}</span></p>
                        <p><strong>Success Rate:</strong> {summary.successRate}</p>
                    </div>

                    <button onClick={onClose} style={{
                        padding: '10px 20px',
                        backgroundColor: '#2196F3',
                        color: 'white',
                        border: 'none',
                        borderRadius: '4px',
                        cursor: 'pointer'
                    }}>
                        Close
                    </button>
                </div>
            </div>
        );
    };

    const removeShippedOrderFromState = useCallback((orderId) => {
        setOrders(prevOrders =>
            prevOrders.filter(order => order.id !== orderId)
        );
    }, []);


    const calculatePrintCost = (width, height, productName, printMethod, printSide = null, printProfile = null) => {
  const area = width * height;
  
  // Check if it's a Hoodie
  const isHoodie = productName && (productName.includes('Hoodie') || productName.includes('hoodie'));

    const isOffWhiteHoodie = productName && (
    productName.includes('Off-White') ||
    productName.includes('Offwhite')
  ) && isHoodie;

  const isOffWhiteWaffleKnit = productName && (
    productName.includes('Off-white waffle knit') || 
    productName.includes('Off-White waffle knit')
);
  
  // Determine the actual print method to use for calculations FIRST
  let actualPrintMethod = '';
  
  if (printSide && typeof printMethod === 'object' && printMethod !== null) {
    // Extract the method for the specific side from the object
    actualPrintMethod = printMethod[printSide] || '';
  } else if (typeof printMethod === 'string') {
    actualPrintMethod = printMethod;
  } else if (typeof printMethod === 'object' && printMethod !== null) {
    // Fallback: try to get any method from the object
    actualPrintMethod = printMethod.front || printMethod.back || '';
  }

  // IMPORTANT: Check if the actual print method for THIS SIDE is DTF
  const isDTFMethod = (isOffWhiteHoodie || isOffWhiteWaffleKnit || (actualPrintMethod && (
    actualPrintMethod === 'DTF' || 
    actualPrintMethod === 'DTF Epson' ||
    (typeof actualPrintMethod === 'string' && actualPrintMethod.includes('DTF'))
  )));
  
  console.log('=== Print Cost Calculation ===');
  console.log('Product:', productName);
  console.log('Print Side:', printSide);
  console.log('Print Method (raw):', printMethod);
  console.log('Actual Print Method:', actualPrintMethod);
  console.log('Is DTF Method:', isDTFMethod);
  console.log('Area:', area);
  
  // For non-Hoodie products, keep flat pricing for sleeves and hoods
  if (!isHoodie) {
    if (printSide && (printSide === 'leftSleeve' || printSide === 'rightSleeve' || printSide === 'sleeve')) {
      console.log('Non-Hoodie Sleeve - Flat ₹20');
      return 20; 
    }

    if (printSide && (printSide === 'leftHood' || printSide === 'rightHood' || printSide === 'hood')) {
      console.log('Non-Hoodie Hood - Flat ₹20');
      return 20; 
    }
  }

  // Determine print profile for the specific side
  let sideProfile = null;
  const isSleeveOrHood = printSide && (
    printSide === 'leftSleeve' || printSide === 'rightSleeve' || printSide === 'sleeve' ||
    printSide === 'leftHood' || printSide === 'rightHood' || printSide === 'hood'
  );
  
  if (!isDTFMethod && !isSleeveOrHood && printProfile && !isOffWhiteHoodie) {
    if (typeof printProfile === 'object') {
      sideProfile = printProfile[printSide] || printProfile.front || printProfile.back;
    } else if (typeof printProfile === 'string') {
      sideProfile = printProfile;
    }
  }
  
  console.log('Side Profile:', sideProfile);

  const isWhiteTshirt = productName &&
    productName.includes('White') &&
    productName.includes('T-shirt') &&
    !isDTFMethod;

  const isBlackBaby = productName &&
    productName.includes('Black') &&
    productName.includes('Baby') &&
    !isDTFMethod;

  const isWhiteBaby = productName &&
    productName.includes('White') &&
    productName.includes('Baby') &&
    !isDTFMethod;

  const isCottonJoggersDTF = productName &&
    productName.includes('Cotton Joggers') &&
    isDTFMethod;

  const isHeavyHoodie = isHoodie && sideProfile === 'heavy' && !isDTFMethod;

  let sizeCosts;
  let pricingType = '';

  // PRIORITY 1: If this side is DTF
  if (isDTFMethod) {
    pricingType = isOffWhiteHoodie ? 'Off-White Hoodie (DTF Pricing)' : 'DTF';
    if (isCottonJoggersDTF) {
      pricingType = 'DTF Cotton Joggers';
      sizeCosts = [
        { maxArea: 5 * 5, cost: 30 },
        { maxArea: 8 * 20, cost: 100 },
        { maxArea: 14 * 7, cost: 75 }
      ];
    } else {
      sizeCosts = [
        { maxArea: 5 * 5, cost: 30 },
        { maxArea: 7 * 9, cost: 55 },
        { maxArea: 8.3 * 11.7, cost: 75 },
        { maxArea: 12 * 12, cost: 85 },
        { maxArea: 14 * 16, cost: 100 },
        { maxArea: 15.5 * 19, cost: 125 }
      ];
    }
  }
  // PRIORITY 2: Heavy Hoodie with DTG
  else if (isHeavyHoodie) {
    pricingType = 'Heavy Hoodie DTG';
    sizeCosts = [
      { maxArea: 5 * 5, cost: 60 },
      { maxArea: 8.3 * 11.7, cost: 90 },
      { maxArea: 12 * 12, cost: 114 },
      { maxArea: 14 * 14, cost: 138 },
      { maxArea: 14 * 16, cost: 162 },
      { maxArea: 15.5 * 19, cost: 198 }
    ];
  }
  // PRIORITY 3: White T-shirt or White Baby (DTG)
  else if (isWhiteTshirt || isWhiteBaby) {
    pricingType = 'White T-shirt/Baby DTG';
    sizeCosts = [
      { maxArea: 5 * 5, cost: 30 },
      { maxArea: 7 * 9, cost: 55 },
      { maxArea: 8.3 * 11.7, cost: 75 },
      { maxArea: 12 * 12, cost: 85 },
      { maxArea: 14 * 16, cost: 100 },
      { maxArea: 15.5 * 19, cost: 125 }
    ];
  }
  // PRIORITY 4: Black Baby with DTG
  else if (isBlackBaby) {
    pricingType = 'Black Baby DTG';
    sizeCosts = [
      { maxArea: 5 * 5, cost: 50 },
      { maxArea: 6 * 10, cost: 75 },
      { maxArea: 8.3 * 11.7, cost: 95 },
      { maxArea: 10 * 12, cost: 105 }
    ];
  }
  // PRIORITY 5: Standard Hoodie with DTG
  else if (isHoodie) {
    pricingType = 'Standard Hoodie DTG';
    sizeCosts = [
      { maxArea: 5 * 5, cost: 50 },
      { maxArea: 7 * 9, cost: 75 },
      { maxArea: 8.3 * 11.7, cost: 95 },
      { maxArea: 12 * 12, cost: 115 },
      { maxArea: 14 * 16, cost: 135 },
      { maxArea: 15.5 * 19, cost: 165 }
    ];
  }
  // PRIORITY 6: Default DTG pricing
  else {
    pricingType = 'Default DTG';
    sizeCosts = [
      { maxArea: 5 * 5, cost: 50 },
      { maxArea: 7 * 9, cost: 75 },
      { maxArea: 8.3 * 11.7, cost: 95 },
      { maxArea: 12 * 12, cost: 115 },
      { maxArea: 14 * 16, cost: 135 },
      { maxArea: 15.5 * 19, cost: 165 }
    ];
  }

  console.log('Pricing Type:', pricingType);

  for (const sizeInfo of sizeCosts) {
    if (area <= sizeInfo.maxArea) {
      console.log('Cost:', sizeInfo.cost);
      console.log('=============================\n');
      return sizeInfo.cost;
    }
  }

  const finalCost = sizeCosts[sizeCosts.length - 1].cost;
  console.log('Cost (max):', finalCost);
  console.log('=============================\n');
  return finalCost;
};

    const handleCheckboxChange = (orderId) => {
        setSelectedOrders((prevSelected) =>
            prevSelected.includes(orderId)
                ? prevSelected.filter((id) => id !== orderId) // Remove if already selected
                : [...prevSelected, orderId] // Add if not selected
        );
    };



    useEffect(() => {
        fetchOrders();
    }, []);

    useEffect(() => {
        const extractUniqueSizes = () => {
            const sizes = new Set();
            orders.forEach(order => {
                order.order_items.forEach(item => {
                    const size = getSizeFromSKU(item.sku);
                    sizes.add(size);
                });
            });
            setUniqueSizes(Array.from(sizes));
        };

        extractUniqueSizes();
    }, [orders]);

    const getSizeFromSKU = (sku) => {
        const parts = sku.split('-');

        // If there are at least 3 parts, check if the last part is a size or color
        if (parts.length >= 3) {
            // Common size patterns (you may need to adjust based on your specific size formats)
            const sizePattern = /^(XS|S|M|L|XL|XXL|XXXL|\d+|one size)$/i;

            // Check if last part matches size pattern
            if (sizePattern.test(parts[parts.length - 1])) {
                return parts[parts.length - 1];
            }
            // If last part is not a size, try second-to-last part
            else if (sizePattern.test(parts[parts.length - 2])) {
                return parts[parts.length - 2];
            }
        }
        return 'N/A';
    };

    const filterOrders = () => {
        let filteredOrders = [...orders];

        filteredOrders = filteredOrders.filter(order => !hiddenOrders.includes(order.id));

        if (selectedDate) {
            filteredOrders = filteredOrders.filter(order => {
                const orderDate = order.createdAt?.toDate();
                if (orderDate) {
                    const formattedOrderDate = orderDate.toISOString().split('T')[0];
                    return formattedOrderDate === selectedDate;
                }
                return false;
            });
        }

        if (selectedPrintMethod !== 'all') {
            filteredOrders = filteredOrders.filter(order =>
                order.order_items?.some(item => item.design?.printMethod === selectedPrintMethod)
            );
        }

        if (selectedBrand !== 'all') {
            filteredOrders = filteredOrders.filter(order => order.brandName === selectedBrand);
        }

        // if (selectedProduct !== 'all') {
        //     filteredOrders = filteredOrders.filter(order =>
        //         order.order_items?.some(item => item.design?.productName === selectedProduct)
        //     );
        // }

        if (selectedProduct !== 'all') {
            filteredOrders = filteredOrders.filter(order =>
                order.order_items?.some(item =>
                    item.design?.productName === selectedProduct ||
                    item.design.variantData?.productName === selectedProduct
                )
            );
        }

        if (sortBySize !== 'none') {
            filteredOrders = filteredOrders.filter(order =>
                order.order_items?.some(item => getSizeFromSKU(item.sku) === sortBySize)
            );
        }

        if (selectedGSM !== 'all') {
            filteredOrders = filteredOrders.filter(order =>
                order.order_items?.some(item => item.design?.productGSM === selectedGSM)
            );
        }

        const hasFrontDesign = (design) => {
            if (!design?.frontDesign) return false;

            if (typeof design.frontDesign === 'string') {
                return design.frontDesign !== '' && design.frontDesign !== 'N/A' && design.frontDesign !== null;
            }

            if (typeof design.frontDesign === 'object' && design.frontDesign !== null) {
                return !!(design.frontDesign.frontLeftFull ||
                    design.frontDesign.frontLeftLogo ||
                    design.frontDesign.frontRightFull ||
                    design.frontDesign.frontRightLogo);
            }

            return false;
        };

        const hasBackDesign = (design) => {
            if (!design?.backDesign) return false;

            if (typeof design.backDesign === 'string') {
                return design.backDesign !== '' && design.backDesign !== 'N/A' && design.backDesign !== null;
            }

            if (typeof design.backDesign === 'object' && design.backDesign !== null) {
                return !!(design.backDesign.backLeftFull ||
                    design.backDesign.backRightFull ||
                    design.backDesign.backBumArea);
            }

            return false;
        };

        // Modified print side filter to include orders with null designs
        if (printSideFilter === 'front') {
            filteredOrders = filteredOrders.filter(order =>
                order.order_items?.some(item =>
                    hasFrontDesign(item.design) && !hasBackDesign(item.design)
                )
            );
        } else if (printSideFilter === 'back') {
            filteredOrders = filteredOrders.filter(order =>
                order.order_items?.some(item =>
                    hasBackDesign(item.design) && !hasFrontDesign(item.design)
                )
            );
        } else if (printSideFilter === 'both') {
            filteredOrders = filteredOrders.filter(order =>
                order.order_items?.some(item =>
                    hasFrontDesign(item.design) && hasBackDesign(item.design)
                )
            );
        }
        // Remove the 'all' case completely - don't filter anything for 'all'

        if (orderType === 'branding') {
            filteredOrders = filteredOrders.filter(order => order.brandingName);
        }

        if (orderType === 'rto') {
            filteredOrders = filteredOrders.filter(order => {
                return order.order_items.some(item => item.RTOinventory === true);
            });
        }

        if (orderType === 'singleitem') {
            filteredOrders = filteredOrders.filter(order => order.order_items.length === 1);
        } else if (orderType === 'multiitem') {
            filteredOrders = filteredOrders.filter(order => order.order_items.length > 1);
        }



if (orderType === 'blanks') {
    filteredOrders = filteredOrders.filter(order => {
        return order.order_items.some(item => {
            const designData = getDesignData(item);
            return designData?.isBlankProduct === true;
        });
    });
}

  if (orderType === 'joggers') {
    filteredOrders = filteredOrders.filter(order => {
        return order.order_items.some(item =>
            item.design?.productName?.toLowerCase().includes('cotton joggers')
        );
    });
}

        if (orderType === 'sleeves') {
            filteredOrders = filteredOrders.filter(order => {
                return order.order_items.some(item =>
                    item.design?.leftSleeveDesign || item.design?.rightSleeveDesign
                );
            });
        }

        if (orderType === 'hoods') {
            filteredOrders = filteredOrders.filter(order => {
                return order.order_items.some(item =>
                    item.design?.leftHoodDesign || item.design?.rightHoodDesign
                );
            });
        }


// filteredOrders = filteredOrders.filter(order => 
//     !order.order_items.some(item => {
//         const name = (item.design?.productName || '').toLowerCase();
//         const size = getSizeFromSKU(item.sku).toUpperCase();
        
//         if (name.includes('off-white waffle knit') && (size === 'S' || size === 'M' || size === 'L')) return true;
//         if (name.includes('black waffle knit') && (size === 'S' || size === 'M' || size === 'L')) return true;
        
//         return false;
//     })
// );

        return filteredOrders;
    };
    const filteredOrders = filterOrders();


    const buildFileList = (filteredOrders, selectedOrders, brandingDetails, getSizeFromSKU) => {
    const files = [];
    const fileNameCounts = {};

    const isValidUrl = url =>
        typeof url === 'string' &&
        url.startsWith('http') &&
        !url.includes('undefined') &&
        !url.includes('null');

    const getUniqueFileName = (baseFileName, folder) => {
        const key = `${folder}/${baseFileName}`;
        if (!fileNameCounts[key]) {
            fileNameCounts[key] = 1;
            return `${folder}/${baseFileName}`;
        }
        fileNameCounts[key]++;
        const n = fileNameCounts[key];
        const dot = baseFileName.lastIndexOf('.');
        return dot === -1
            ? `${folder}/${baseFileName} ${n}`
            : `${folder}/${baseFileName.substring(0, dot)} ${n}${baseFileName.substring(dot)}`;
    };

    const mapProductName = (name = '') => {
        if (!name) return 'Unknown Product';
        const cleaned = name.replace(/T-?shirt|Tee/gi, '').trim();
        if (/Off\s*White\s+Oversized\s+Hoodie/i.test(cleaned)) return 'Off-White Oversized Hoodie';
        if (/Black\s+Oversized\s+Hoodie/i.test(cleaned)) return 'Black Oversized Hoodie';
        if (/Mocha\s+Brown\s+Oversized\s+Hoodie/i.test(cleaned)) return 'Mocha Brown Oversized Hoodie';
        if (/Sky\s+Blue\s+Oversized\s+Hoodie/i.test(cleaned)) return 'Sky Blue Oversized Hoodie';
        if (/Bottle\s+Green\s+Oversized\s+Hoodie/i.test(cleaned)) return 'Bottle Green Oversized Hoodie';
        if (/Hoodie/i.test(cleaned)) return cleaned.replace(/\s+/g, ' ');
        if (/Zipper\s+Hoodie/i.test(name)) return 'Zipper Hoodie';
        if (/Denim\s+Blue\s+Acidwash.*Oversized/i.test(cleaned)) return 'Denim Blue AW';
        if (/Brown\s+Acidwash.*Oversized/i.test(cleaned)) return 'Brown AW';
        if (/Dark\s+Grey\s+Acidwash.*Oversized/i.test(cleaned)) return 'Grey AW';
        if (/Maroon\s+Acidwash.*Oversized/i.test(cleaned)) return 'Maroon AW';
        if (/Off\s*White\s+Oversized/i.test(cleaned)) return 'Offwhite';
        if (/Black\s+Oversized/i.test(cleaned)) return 'Black Ovr';
        if (/White\s+Oversized/i.test(cleaned)) return 'White Ovr';
        if (/Acidwash\s+Oversized/i.test(cleaned)) return 'AW';
        if (/White\s+Regular/i.test(cleaned)) return 'White Regular';
        if (/Black\s+Regular/i.test(cleaned)) return 'Black Regular';
        if (/White\s+Baby/i.test(cleaned)) return 'White Baby';
        if (/Black\s+Baby/i.test(cleaned)) return 'Black Baby';
        return cleaned.replace(/\s+/g, ' ');
    };

    const mapSize = (s = '') => {
        const u = s.toUpperCase();
        if (u === 'S') return 'Small';
        if (u === 'M') return 'Medium';
        if (u === 'L') return 'Large';
        return s || 'Unknown Size';
    };

    const extractGSM = gsm => gsm?.match(/\d+/)?.[0] || 'UnknownGSM';

    const getPrintMethodInfo = (printMethod, side) => {
        let method = typeof printMethod === 'string' ? printMethod
            : (typeof printMethod === 'object' && side) ? (printMethod?.[side] || '') : '';
        return /DTF/i.test(method) && !/DTG/i.test(method) ? 'DTF ' : '';
    };

    const getMockupImages = (item) => {
        return {
            frontMockup: item.design?.frontImage || '',
            backMockup: item.design?.backImage || '',
            leftSleeveMockup: item.design?.leftImage || '',
            rightSleeveMockup: item.design?.rightImage || '',
            leftHoodMockup: item.design?.leftHood || '',
            rightHoodMockup: item.design?.rightHood || ''
        };
    };

    for (const order of filteredOrders) {
        if (!selectedOrders.includes(order.id)) continue;

        const orderIdSuffix = order.id.slice(-5);
        const baseBrandName = order.brandName || 'Unknown Brand';
        const brandFolder = order.neckLabels ? `${baseBrandName} NL` : baseBrandName;

        order.order_items.forEach((item, itemIndex) => {
            const productNameRaw = item.design?.productName;
            const productName = mapProductName(productNameRaw);
            const size = mapSize(getSizeFromSKU(item.sku));
            const gsm = extractGSM(item.design?.productGSM);
            const units = item.units || 1;
            const rtoPrefix = item.RTOinventory ? 'RTO_' : '';
            const itemId = order.order_items.length > 1 && itemIndex > 0 ? ` ${itemIndex + 1}` : '';
            const printMethod = item.design?.originalPrintMethod || item.design?.printMethod;
            const frontPMInfo = getPrintMethodInfo(printMethod, 'front');
            const backPMInfo = getPrintMethodInfo(printMethod, 'back');
            const mockupImages = getMockupImages(item);

            const frontUrl = item.design?.frontDesign || '';
            const backUrl = item.design?.backDesign || '';
            const frontLeftUrl = item.design?.frontLeftDesign || '';
            const frontRightUrl = item.design?.frontRightDesign || '';
            const hasFront = isValidUrl(frontUrl);
            const hasBack = isValidUrl(backUrl);
            const hasFrontLeft = isValidUrl(frontLeftUrl);
            const hasFrontRight = isValidUrl(frontRightUrl);

            const frontWidth = item.design?.Printsizes?.front?.width?.toFixed(2);
            const backWidth = item.design?.Printsizes?.back?.width?.toFixed(2);
            const leftHoodWidth = item.design?.Printsizes?.leftHood?.width?.toFixed(2);
            const rightHoodWidth = item.design?.Printsizes?.rightHood?.width?.toFixed(2);
            const frontLeftWidth = item.design?.Printsizes?.frontLeft?.width?.toFixed(2);
            const frontRightWidth = item.design?.Printsizes?.frontRight?.width?.toFixed(2);

            const isZipperHoodieDTF = productNameRaw?.includes('Zipper Hoodie') &&
                frontPMInfo === 'DTF ' && (hasFrontLeft || hasFrontRight);

            // Blank product
            if (item.design?.isBlankProduct === true) {
                for (let u = 1; u <= units; u++) {
                    const unitSuffix = units > 1 ? `_${u}` : '';
                    const fileName = getUniqueFileName(
                        `${rtoPrefix}Blank_${productName} ${gsm} ${size}${unitSuffix}${itemId} ${orderIdSuffix}.txt`,
                        brandFolder
                    );
                    files.push({ url: null, path: fileName, isText: true, content: `Blank Product\nOrder: ${order.id}\nProduct: ${productName}\nSize: ${size}\nGSM: ${gsm}` });
                }
                return;
            }

            for (let u = 1; u <= units; u++) {
                const unitSuffix = units > 1 ? `_${u}` : '';

                // Zipper Hoodie front left
                if (isZipperHoodieDTF && hasFrontLeft) {
                    files.push({ url: frontLeftUrl, path: getUniqueFileName(`${rtoPrefix}DTF ${productName} ${gsm} ${size}${unitSuffix}${itemId} frontleft Width ${frontLeftWidth || '0'} ${orderIdSuffix}.png`, brandFolder) });
                    if (isValidUrl(mockupImages.frontMockup)) {
                        files.push({ url: mockupImages.frontMockup, path: getUniqueFileName(`${orderIdSuffix}mockupFront${unitSuffix}${itemId}.png`, brandFolder) });
                    }
                }

                // Zipper Hoodie front right
                if (isZipperHoodieDTF && hasFrontRight) {
                    files.push({ url: frontRightUrl, path: getUniqueFileName(`${rtoPrefix}DTF ${productName} ${gsm} ${size}${unitSuffix}${itemId} frontright Width ${frontRightWidth || '0'} ${orderIdSuffix}.png`, brandFolder) });
                }

                // Regular front
                if (!isZipperHoodieDTF && hasFront) {
                    const name = hasBack
                        ? `${rtoPrefix}${frontPMInfo}${productName} ${gsm} ${size}${unitSuffix}${itemId} front Width ${frontWidth || '0'} ${orderIdSuffix}.png`
                        : `${rtoPrefix}${frontPMInfo}${productName} ${gsm} ${size}${unitSuffix}${itemId} Width ${frontWidth || '0'} ${orderIdSuffix}.png`;
                    files.push({ url: frontUrl, path: getUniqueFileName(name, brandFolder) });
                    if (isValidUrl(mockupImages.frontMockup)) {
                        files.push({ url: mockupImages.frontMockup, path: getUniqueFileName(`${orderIdSuffix}mockupFront${unitSuffix}${itemId}.png`, brandFolder) });
                    }
                }

                // Back
                if (hasBack) {
                    const name = hasFront
                        ? `${rtoPrefix}${backPMInfo}${productName} ${gsm} ${size}${unitSuffix}${itemId} back Width ${backWidth || '0'} ${orderIdSuffix}.png`
                        : `${rtoPrefix}${backPMInfo}${productName} ${gsm} ${size}${unitSuffix}${itemId} back only Width ${backWidth || '0'} ${orderIdSuffix}.png`;
                    files.push({ url: backUrl, path: getUniqueFileName(name, brandFolder) });
                    if (isValidUrl(mockupImages.backMockup)) {
                        files.push({ url: mockupImages.backMockup, path: getUniqueFileName(`${orderIdSuffix}mockupBack${unitSuffix}${itemId}.png`, brandFolder) });
                    }
                }

                // Left sleeve (handles both upper/lower and single)
                if (item.design?.leftSleeveDesign || item.design?.leftSleeveUpperDesign || item.design?.leftSleeveLowerDesign) {
                    const upperUrl = item.design?.leftSleeveUpperDesign;
                    const lowerUrl = item.design?.leftSleeveLowerDesign;
                    const singleUrl = item.design?.leftSleeveDesign;
                    const upperWidth = item.design?.Printsizes?.leftSleeveUpper?.width?.toFixed(2);
                    const lowerWidth = item.design?.Printsizes?.leftSleeveLower?.width?.toFixed(2);
                    const singleWidth = item.design?.Printsizes?.leftSleeve?.width?.toFixed(2);

                    if (upperUrl && isValidUrl(upperUrl)) {
                        files.push({ url: upperUrl, path: getUniqueFileName(`${rtoPrefix}leftsleeveUpper ${frontPMInfo}${productName} ${gsm} ${size}${unitSuffix}${itemId} Width ${upperWidth || '0'} ${orderIdSuffix}.png`, brandFolder) });
                    }
                    if (lowerUrl && isValidUrl(lowerUrl)) {
                        files.push({ url: lowerUrl, path: getUniqueFileName(`${rtoPrefix}leftsleeveLower ${frontPMInfo}${productName} ${gsm} ${size}${unitSuffix}${itemId} Width ${lowerWidth || '0'} ${orderIdSuffix}.png`, brandFolder) });
                    }
                    if (!upperUrl && !lowerUrl && singleUrl && isValidUrl(singleUrl)) {
                        files.push({ url: singleUrl, path: getUniqueFileName(`${rtoPrefix}leftsleeve ${frontPMInfo}${productName} ${gsm} ${size}${unitSuffix}${itemId} Width ${singleWidth || '0'} ${orderIdSuffix}.png`, brandFolder) });
                    }
                    if (isValidUrl(mockupImages.leftSleeveMockup)) {
                        files.push({ url: mockupImages.leftSleeveMockup, path: getUniqueFileName(`${orderIdSuffix}mockupLeftSleeve${unitSuffix}${itemId}.png`, brandFolder) });
                    }
                }

                // Right sleeve
                if (item.design?.rightSleeveDesign || item.design?.rightSleeveUpperDesign || item.design?.rightSleeveLowerDesign) {
                    const upperUrl = item.design?.rightSleeveUpperDesign;
                    const lowerUrl = item.design?.rightSleeveLowerDesign;
                    const singleUrl = item.design?.rightSleeveDesign;
                    const upperWidth = item.design?.Printsizes?.rightSleeveUpper?.width?.toFixed(2);
                    const lowerWidth = item.design?.Printsizes?.rightSleeveLower?.width?.toFixed(2);
                    const singleWidth = item.design?.Printsizes?.rightSleeve?.width?.toFixed(2);

                    if (upperUrl && isValidUrl(upperUrl)) {
                        files.push({ url: upperUrl, path: getUniqueFileName(`${rtoPrefix}rightsleeveUpper ${frontPMInfo}${productName} ${gsm} ${size}${unitSuffix}${itemId} Width ${upperWidth || '0'} ${orderIdSuffix}.png`, brandFolder) });
                    }
                    if (lowerUrl && isValidUrl(lowerUrl)) {
                        files.push({ url: lowerUrl, path: getUniqueFileName(`${rtoPrefix}rightsleeveLower ${frontPMInfo}${productName} ${gsm} ${size}${unitSuffix}${itemId} Width ${lowerWidth || '0'} ${orderIdSuffix}.png`, brandFolder) });
                    }
                    if (!upperUrl && !lowerUrl && singleUrl && isValidUrl(singleUrl)) {
                        files.push({ url: singleUrl, path: getUniqueFileName(`${rtoPrefix}rightsleeve ${frontPMInfo}${productName} ${gsm} ${size}${unitSuffix}${itemId} Width ${singleWidth || '0'} ${orderIdSuffix}.png`, brandFolder) });
                    }
                    if (isValidUrl(mockupImages.rightSleeveMockup)) {
                        files.push({ url: mockupImages.rightSleeveMockup, path: getUniqueFileName(`${orderIdSuffix}mockupRightSleeve${unitSuffix}${itemId}.png`, brandFolder) });
                    }
                }

                // Left hood
                if (item.design?.leftHoodDesign && isValidUrl(item.design.leftHoodDesign)) {
                    const printProfile = item.design?.printProfile;
                    const isHeavyHoodie = productName.includes('Hoodie') && printProfile?.front === 'heavy';
                    const ink60Prefix = isHeavyHoodie ? 'ink60 ' : '';
                    files.push({ url: item.design.leftHoodDesign, path: getUniqueFileName(`${rtoPrefix}${ink60Prefix}lefthood ${frontPMInfo}${productName} ${gsm} ${size}${unitSuffix}${itemId} Width ${leftHoodWidth || '0'} ${orderIdSuffix}.png`, brandFolder) });
                    if (isValidUrl(mockupImages.leftHoodMockup)) {
                        files.push({ url: mockupImages.leftHoodMockup, path: getUniqueFileName(`${orderIdSuffix}mockupLeftHood${unitSuffix}${itemId}.png`, brandFolder) });
                    }
                }

                // Right hood
                if (item.design?.rightHoodDesign && isValidUrl(item.design.rightHoodDesign)) {
                    const printProfile = item.design?.printProfile;
                    const isHeavyHoodie = productName.includes('Hoodie') && printProfile?.front === 'heavy';
                    const ink60Prefix = isHeavyHoodie ? 'ink60 ' : '';
                    files.push({ url: item.design.rightHoodDesign, path: getUniqueFileName(`${rtoPrefix}${ink60Prefix}righthood ${frontPMInfo}${productName} ${gsm} ${size}${unitSuffix}${itemId} Width ${rightHoodWidth || '0'} ${orderIdSuffix}.png`, brandFolder) });
                    if (isValidUrl(mockupImages.rightHoodMockup)) {
                        files.push({ url: mockupImages.rightHoodMockup, path: getUniqueFileName(`${orderIdSuffix}mockupRightHood${unitSuffix}${itemId}.png`, brandFolder) });
                    }
                }
            }
        });

        // Neck labels
        if (order.neckLabels) {
            const orderBranding = brandingDetails.filter(b => b.brandName === baseBrandName);
            const processedNeckLabels = new Set();
            orderBranding.forEach((branding, idx) => {
                if (branding.Neck_label && !processedNeckLabels.has(branding.Neck_label) && isValidUrl(branding.Neck_label)) {
                    processedNeckLabels.add(branding.Neck_label);
                    const darkLight = branding.isDark === true ? 'dark' : branding.isDark === false ? 'light' : '';
                    const labelName = darkLight ? `${darkLight}_NeckLabel` : 'NeckLabel';
                    const fileName = idx === 0 ? `${brandFolder}/${labelName}.png` : `${brandFolder}/${labelName}${idx + 1}.png`;
                    files.push({ url: branding.Neck_label, path: fileName });
                }
            });
        }
    }

    return files;
};



const BACKEND = 'http://localhost:8080';

const handleDesignDownload = async () => {
    if (selectedOrders.length === 0) {
        alert('Please select orders first');
        return;
    }

    // ⚡ Instant download if master ZIP is ready
    if (masterZip.status === 'ready' && masterZip.url) {
        window.open(masterZip.url, '_blank');
        return;
    }

    setIsDownloading(true);
    const jobId = `zip_${Date.now()}`;
    setDownloadJobId(jobId);
    setDownloadProgress({ current: 0, total: selectedOrders.length });

    try {
        // Check per-order cache
        const { data: cacheCheck } = await axios.get(
            `${BACKEND}/api/check-precache?orderIds=${selectedOrders.join(',')}`
        );
        const { ready, missing } = cacheCheck;
        const readyCount = Object.keys(ready).length;
        console.log(`Cache: ${readyCount} ready, ${missing.length} missing`);

        // All cached → merge and stream
        if (missing.length === 0 && readyCount > 0) {
            console.log('All cached — downloading merged ZIP');
            setDownloadProgress({ current: 50, total: 100 });

            const response = await axios.post(
                `${BACKEND}/api/merge-precached-zips`,
                { orderIds: selectedOrders },
                { responseType: 'blob', timeout: 300000 }
            );

            const url = window.URL.createObjectURL(new Blob([response.data]));
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', 'designs.zip');
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);

            setIsDownloading(false);
            setDownloadProgress({ current: 0, total: 0 });
            return;
        }

        // Some missing → live generation
        console.log(`${missing.length} not cached — live generation`);
        const files = buildFileList(filteredOrders, selectedOrders, brandingDetails, getSizeFromSKU);

        if (files.length === 0) {
            alert('No design files found');
            setIsDownloading(false);
            return;
        }

        setDownloadProgress({ current: 0, total: files.length });
        await axios.post(`${BACKEND}/api/generate-designs-zip`, { files, jobId });

        const pollInterval = setInterval(async () => {
            try {
                const { data } = await axios.get(`${BACKEND}/api/zip-status/${jobId}`);
                if (data.progress !== undefined) {
                    setDownloadProgress({ current: data.progress, total: data.total || files.length });
                }
                if (data.status === 'done') {
                    clearInterval(pollInterval);
                    window.open(data.downloadUrl, '_blank');
                    setIsDownloading(false);
                    setDownloadProgress({ current: 0, total: 0 });
                }
                if (data.status === 'error') {
                    clearInterval(pollInterval);
                    alert('ZIP failed: ' + data.message);
                    setIsDownloading(false);
                    setDownloadProgress({ current: 0, total: 0 });
                }
            } catch (e) { console.error('Poll error:', e); }
        }, 3000);

    } catch (error) {
        console.error('Download failed:', error);
        alert('Download failed: ' + error.message);
        setIsDownloading(false);
        setDownloadProgress({ current: 0, total: 0 });
    }
};

// Add this new function after handleDesignDownload function

const handleDesignDownload2 = async () => {
    if (selectedOrders.length === 0) {
        alert('Please select orders first');
        return;
    }

    setIsDownloading(true);
    const jobId = `zip2_${Date.now()}`;
    setDownloadJobId(jobId);
    setDownloadProgress({ current: 0, total: 0 });

    try {
        // Check pre-cache
        const orderIdsParam = selectedOrders.join(',');
        const { data: cacheCheck } = await axios.get(
            `http://localhost:8080/api/check-precache?orderIds=${orderIdsParam}`
        );

        const { ready, missing } = cacheCheck;
        const readyCount = Object.keys(ready).length;

        setPrecacheStatus({ ready: readyCount, total: selectedOrders.length });

        if (missing.length === 0 && readyCount > 0) {
            const urls = Object.values(ready);
            urls.forEach((url, index) => {
                setTimeout(() => window.open(url, '_blank'), index * 500);
            });
            setIsDownloading(false);
            setDownloadProgress({ current: 0, total: 0 });
            return;
        }

        // Fall back to live generation
        const files = buildFileList(filteredOrders, selectedOrders, brandingDetails, getSizeFromSKU);

        if (files.length === 0) {
            alert('No design files found for selected orders');
            setIsDownloading(false);
            return;
        }

        setDownloadProgress({ current: 0, total: files.length });

        await axios.post('http://localhost:8080/api/generate-designs-zip', { files, jobId });

        const pollInterval = setInterval(async () => {
            try {
                const { data } = await axios.get(
                    `http://localhost:8080/api/zip-status/${jobId}`
                );

                if (data.progress !== undefined) {
                    setDownloadProgress({
                        current: data.progress,
                        total: data.total || files.length
                    });
                }

                if (data.status === 'done') {
                    clearInterval(pollInterval);
                    window.open(data.downloadUrl, '_blank');
                    setIsDownloading(false);
                    setDownloadProgress({ current: 0, total: 0 });
                }

                if (data.status === 'error') {
                    clearInterval(pollInterval);
                    alert('ZIP generation failed: ' + data.message);
                    setIsDownloading(false);
                    setDownloadProgress({ current: 0, total: 0 });
                }
            } catch (pollError) {
                console.error('Polling error:', pollError);
            }
        }, 3000);

    } catch (error) {
        console.error('Download failed:', error);
        alert('Download failed: ' + error.message);
        setIsDownloading(false);
        setDownloadProgress({ current: 0, total: 0 });
    }
};


const downloadStockPDF = () => {
    if (filteredOrders.length === 0) {
        alert('No orders to generate PDF');
        return;
    }

    const stockData = {};
    const blankStockData = {}

    const isDTFBothSides = (design) => {
        if (!design) return false;
        
        const printMethod = design.originalPrintMethod || design.printMethod;
        
        const isDTF = printMethod && 
                      typeof printMethod === 'string' && 
                      /DTF/i.test(printMethod) && 
                      !/DTG/i.test(printMethod);
        
        if (!isDTF) return false;
        
        const hasFrontDesign = design.frontDesign && design.frontDesign !== '' && design.frontDesign !== 'N/A';
        const hasBackDesign = design.backDesign && design.backDesign !== '' && design.backDesign !== 'N/A';
        
        return hasFrontDesign && hasBackDesign;
    };

    const shouldExcludeDTFItem = (design) => {
        if (!design) return false;
        
        const printMethod = design.originalPrintMethod || design.printMethod;
        
        if (printMethod && typeof printMethod === 'string') {
            const isDTF = /DTF/i.test(printMethod) && !/DTG/i.test(printMethod);
            return isDTF;
        }

        if (printMethod && typeof printMethod === 'object') {
            const frontMethod = printMethod.front;
            const backMethod = printMethod.back;
            
            const frontIsDTF = frontMethod && 
                              typeof frontMethod === 'string' && 
                              /DTF/i.test(frontMethod) && 
                              !/DTG/i.test(frontMethod);
            
            const backIsDTF = backMethod && 
                             typeof backMethod === 'string' && 
                             /DTF/i.test(backMethod) && 
                             !/DTG/i.test(backMethod);
            
            if (frontIsDTF && (backMethod === null || !backMethod)) {
                return true;
            }
            
            if (backIsDTF && (frontMethod === null || !frontMethod)) {
                return true;
            }

            if (backIsDTF && frontIsDTF) {
                return true;
            }
        }   
        
        return false;
    };

    filteredOrders.forEach(order => {
        if (!selectedOrders.includes(order.id)) return;

        const brandName = order.brandName || 'Unknown Brand';

        order.order_items.forEach(item => {
            // Skip RTO items
            if (item.RTOinventory) {
                return;
            }

            const productName = item.design?.productName || 'Unknown Product';
            const gsm = item.design?.productGSM || '';
            const size = getSizeFromSKU(item.sku) || 'Unknown Size';
            const units = item.units || 1;

            if (productName.includes('Cotton Joggers')) {
                return;
            }

            // Clean product name for display
            const cleanProductName = productName.replace(/T-?shirt|Tee/gi, '').trim();
            
            // Create product key with GSM (no brand name)
            const productKey = gsm ? `${cleanProductName} ${gsm}` : cleanProductName;

// Handle blank items using isBlankProduct flag (keep brand name for blanks)
if (item.design?.isBlankProduct === true) {
    if (!blankStockData[brandName]) {
        blankStockData[brandName] = {};
    }
    if (!blankStockData[brandName][productKey]) {
        blankStockData[brandName][productKey] = {};
    }
    if (!blankStockData[brandName][productKey][size]) {
        blankStockData[brandName][productKey][size] = { quantity: 0 };
    }
    blankStockData[brandName][productKey][size].quantity += units;
    return;
}
            
            // Skip DTF items with both sides
            if (isDTFBothSides(item.design)) {
                return;
            }

            // Skip DTF items with only one side
            if (shouldExcludeDTFItem(item.design)) {
                return;
            }

            // Group by product name only (not by brand)
            if (!stockData[productKey]) {
                stockData[productKey] = {};
            }

            if (!stockData[productKey][size]) {
                stockData[productKey][size] = { quantity: 0, backQuantity: 0, designs: [] };
            }

            // Store design info to determine print type
            stockData[productKey][size].quantity += units;
            stockData[productKey][size].designs.push({ design: item.design, units: units });
        });
    });

    // Function to calculate print area
    const calculatePrintArea = (width, height) => {
        if (!width || !height) return 0;
        
        const w = typeof width === 'string' ? parseFloat(width) : width;
        const h = typeof height === 'string' ? parseFloat(height) : height;
        
        return w * h;
    };

    // Function to determine if we should show "Back" indicator and return back count
    const getBackInfo = (designs) => {
        if (!designs || designs.length === 0) return { showBack: false, backCount: 0 };
        
        let backCount = 0;
        
        for (const entry of designs) {
        const design = entry.design;
        const units = entry.units || 1;
            const hasBackPrint = design?.hasBackPrint || 
                                design?.backDesign || 
                                design?.Printsizes?.back?.width ||
                                false;
            
            const hasFrontPrint = design?.hasFrontPrint || 
                                 design?.frontDesign || 
                                 design?.Printsizes?.front?.width ||
                                 false;
            
            if (hasFrontPrint && !hasBackPrint) {
                continue;
            }
            
            if (hasBackPrint && !hasFrontPrint) {
                backCount += units;
                continue;
            }
            
            if (hasBackPrint && hasFrontPrint) {
                const frontWidth = design?.Printsizes?.front?.width;
                const frontHeight = design?.Printsizes?.front?.height;
                const backWidth = design?.Printsizes?.back?.width;
                const backHeight = design?.Printsizes?.back?.height;
                
                const frontArea = calculatePrintArea(frontWidth, frontHeight);
                const backArea = calculatePrintArea(backWidth, backHeight);
                
                if (backArea > frontArea) {
                    backCount += units;
                    continue;
                }
                
                if (frontArea >= backArea) {
                    continue;
                }
            }
            
            if (hasBackPrint) {
                backCount += units;
            }
        }
        
        return { showBack: backCount > 0, backCount: backCount, isHighBack: designs.some(d => d?.isHighBack === true) };
    };

    // Function to format size names
    const formatSize = (size) => {
        const sizeUpper = size.toUpperCase();
        if (sizeUpper === 'S') return 'Small';
        if (sizeUpper === 'M') return 'Medium';
        if (sizeUpper === 'L') return 'Large';
        if (sizeUpper === 'XS') return 'XS';
        if (sizeUpper === 'XL') return 'XL';
        if (sizeUpper === 'XXL') return 'XXL';
        return size;
    };

    // Create PDF
    const doc = new jsPDF();
    let yPosition = 20;
    const pageHeight = doc.internal.pageSize.height;
    const marginBottom = 20;

    doc.setFontSize(16);
    doc.setFont(undefined, 'bold');
    doc.text('Stock Report', 20, yPosition);
    yPosition += 15;

    // Iterate through products (not brands)
    Object.keys(stockData).forEach(productKey => {
        // Check if we need a new page
        if (yPosition > pageHeight - marginBottom - 30) {
            doc.addPage();
            yPosition = 20;
        }

        // Product name
       doc.setFontSize(12);
    doc.setFont(undefined, 'bold');
    doc.text(productKey, 20, yPosition);
    yPosition += 6;

        // Sizes and quantities
        Object.keys(stockData[productKey]).forEach(size => {
            const sizeData = stockData[productKey][size];
            const quantity = sizeData.quantity;
            const designs = sizeData.designs;
            const formattedSize = formatSize(size);
            const backInfo = getBackInfo(designs);
            
            // Check if we need a new page
            if (yPosition > pageHeight - marginBottom - 8) {
                doc.addPage();
                yPosition = 20;
            }

            doc.setFontSize(10);
            doc.text(`${formattedSize}.`, 25, yPosition);
            doc.text(`${quantity}`, 70, yPosition);
            
            // Add "Back" indicator with count if needed
 if (backInfo.showBack) {
    doc.text(`${backInfo.isHighBack ? 'High Back' : 'Back'} (${backInfo.backCount})`, 85, yPosition);
}
            
            yPosition += 5;
        });

        yPosition += 5; // Space between products
    });

    // Blank Stock Section (keep brand grouping for blanks)
    if (Object.keys(blankStockData).length > 0) {
        // Check if we need a new page
        if (yPosition > pageHeight - marginBottom - 50) {
            doc.addPage();
            yPosition = 20;
        }

        yPosition += 10;
        
        doc.setFontSize(14);
        doc.setFont(undefined, 'bold');
        doc.setTextColor(255, 0, 0);
        doc.text('Blank Stock', 20, yPosition);
        doc.setTextColor(0, 0, 0);
        yPosition += 10;

        // Iterate through brands for blank items
        Object.keys(blankStockData).forEach(brandName => {
            if (yPosition > pageHeight - marginBottom - 50) {
                doc.addPage();
                yPosition = 20;
            }

            doc.setFontSize(12);
            doc.setFont(undefined, 'bold');
            doc.setTextColor(255, 0, 0);
            doc.text(brandName, 20, yPosition);
            doc.setTextColor(0, 0, 0);
            yPosition += 8;

            Object.keys(blankStockData[brandName]).forEach(productKey => {
                if (yPosition > pageHeight - marginBottom - 30) {
                    doc.addPage();
                    yPosition = 20;
                }

                doc.setFontSize(10);
                doc.setFont(undefined, 'normal');
                doc.setTextColor(255, 0, 0);
                doc.text(productKey, 20, yPosition);
                doc.setTextColor(0, 0, 0);
                yPosition += 6;

                Object.keys(blankStockData[brandName][productKey]).forEach(size => {
                    const quantity = blankStockData[brandName][productKey][size].quantity;
                    const formattedSize = formatSize(size);
                    
                    if (yPosition > pageHeight - marginBottom - 8) {
                        doc.addPage();
                        yPosition = 20;
                    }

                    doc.setFontSize(10);
                    doc.setTextColor(255, 0, 0);
                    doc.text(`${formattedSize}.`, 25, yPosition);
                    doc.text(`${quantity}`, 70, yPosition);
                    doc.setTextColor(0, 0, 0);
                    
                    yPosition += 5;
                });

                yPosition += 3;
            });

            yPosition += 5;
        });
    }

    // Generate filename with current date
    const filename = `Stock_Report_${new Date().toISOString().slice(0, 10)}.pdf`;
    
    // Save the PDF
    doc.save(filename);
};

    const handleJoggersDesignDownload = async () => {
        const zip = new JSZip();
        const imageFetches = [];
        const fileNameCounts = {}; // Track filename occurrences

        const isValidUrl = url =>
            typeof url === 'string' &&
            url.startsWith('http') &&
            !url.includes('undefined') &&
            !url.includes('null');

        const mapProductName = (name = '') => {
            if (!name) return 'Unknown Product';
            const cleaned = name.replace(/Cotton\s+Joggers?/gi, '').trim();

            if (/Black\s+Cotton\s+Joggers?/i.test(name)) return 'Black Cotton Joggers';
            if (/White\s+Cotton\s+Joggers?/i.test(name)) return 'White Cotton Joggers';
            if (/Navy\s+Cotton\s+Joggers?/i.test(name)) return 'Navy Cotton Joggers';
            if (/Grey\s+Cotton\s+Joggers?/i.test(name)) return 'Grey Cotton Joggers';
            if (/Cotton\s+Joggers?/i.test(name)) return 'Cotton Joggers';

            return cleaned.replace(/\s+/g, ' ') || 'Cotton Joggers';
        };

        const mapSize = (skuSize = '') => {
            const size = skuSize.toUpperCase();
            if (size === 'S') return 'Small';
            if (size === 'M') return 'Medium';
            if (size === 'L') return 'Large';
            if (size === 'XL') return 'XLarge';
            if (size === 'XXL') return 'XXLarge';
            return skuSize || 'Unknown Size';
        };

        const extractGSM = gsm => {
            const match = gsm?.match(/\d+/);
            return match ? match[0] : 'UnknownGSM';
        };

        // Function to generate unique filename
        const getUniqueFileName = (baseFileName) => {
            if (!fileNameCounts[baseFileName]) {
                fileNameCounts[baseFileName] = 1;
                return baseFileName;
            } else {
                fileNameCounts[baseFileName]++;
                const number = fileNameCounts[baseFileName];
                // Insert number before the file extension
                const lastDotIndex = baseFileName.lastIndexOf('.');
                if (lastDotIndex === -1) {
                    return `${baseFileName} ${number}`;
                } else {
                    const nameWithoutExt = baseFileName.substring(0, lastDotIndex);
                    const extension = baseFileName.substring(lastDotIndex);
                    return `${nameWithoutExt} ${number}${extension}`;
                }
            }
        };

        // Function to map joggers print areas to readable names
        const mapJoggersPrintArea = (area) => {
            const areaMap = {
                'frontLeftFull': 'FLF',
                'frontRightFull': 'FRF',
                'frontLeftLogo': 'FLL',
                'frontRightLogo': 'FRL',
                'backLeftFull': 'BLF',
                'backRightFull': 'BRF',
                'backBumArea': 'BBA'
            };
            return areaMap[area] || area;
        };

        for (const order of filteredOrders) {
            if (!selectedOrders.includes(order.id)) continue;
            const orderIdSuffix = order.id.slice(-5);

            // Add item index to differentiate multiple items in the same order
            order.order_items.forEach((item, itemIndex) => {
                // Only process Cotton Joggers
                if (!item.design?.productName?.includes('Cotton Joggers')) return;

                const productNameRaw = item.design?.productName;
                const productName = mapProductName(productNameRaw);
                const size = mapSize(getSizeFromSKU(item.sku));
                const gsmRaw = item.design?.productGSM || 'UnknownGSM';
                const gsm = extractGSM(gsmRaw);
                const quantity = item.units || item.quantity || 1; // Get quantity, default to 1

                const Printsizes = item.design?.Printsizes || item.design?.Printsizes;

                if (!Printsizes) {
                    console.warn('No print sizes found for joggers:', { orderId: order.id, sku: item.sku });
                    return;
                }

                // Check if item is RTO inventory
                const rtoPrefix = item.RTOinventory ? 'RTO_' : '';

                // Create unique identifier for each item (only add number for 2nd product onwards)
                const itemIdentifier = order.order_items.length > 1 && itemIndex > 0 ? ` ${itemIndex + 1}` : '';

                let hasAnyValidDesign = false;

                const designImages = item.design?.designImages;

                if (!designImages) {
                    console.warn('No design images found for joggers:', { orderId: order.id, sku: item.sku });
                    return;
                }

                // Process front print areas
                if (Printsizes.front && designImages.front) {
                    Object.keys(Printsizes.front).forEach(printArea => {
                        const printData = Printsizes.front[printArea];
                        const designUrl = designImages.front[printArea] || '';

                        if (isValidUrl(designUrl) && printData?.width && printData?.height) {
                            hasAnyValidDesign = true;
                            const width = printData.width.toFixed(2);
                            const height = printData.height.toFixed(2);
                            const areaCode = mapJoggersPrintArea(printArea);

                            // Fetch once and add multiple times based on quantity
                            imageFetches.push(
                                fetch(designUrl)
                                    .then(res => {
                                        if (!res.ok) throw new Error(`Failed to fetch ${printArea}: ${designUrl}`);
                                        return res.blob();
                                    })
                                    .then(blob => {
                                        // Add the same blob multiple times with unique filenames
                                        for (let q = 0; q < quantity; q++) {
                                            const baseFileName = `${rtoPrefix}${productName} ${gsm} ${size}${itemIdentifier} ${areaCode} W${width} H${height} ${orderIdSuffix}.png`;
                                            const uniqueFileName = getUniqueFileName(baseFileName);
                                            zip.file(uniqueFileName, blob);
                                        }
                                    })
                                    .catch(err => {
                                        console.warn(err.message);
                                    })
                            );
                        }
                    });
                }

                // Process back print areas
                if (Printsizes.back && designImages.back) {
                    Object.keys(Printsizes.back).forEach(printArea => {
                        const printData = Printsizes.back[printArea];
                        const designUrl = designImages.back[printArea] || '';

                        if (isValidUrl(designUrl) && printData?.width && printData?.height) {
                            hasAnyValidDesign = true;
                            const width = printData.width.toFixed(2);
                            const height = printData.height.toFixed(2);
                            const areaCode = mapJoggersPrintArea(printArea);

                            // Fetch once and add multiple times based on quantity
                            imageFetches.push(
                                fetch(designUrl)
                                    .then(res => {
                                        if (!res.ok) throw new Error(`Failed to fetch ${printArea}: ${designUrl}`);
                                        return res.blob();
                                    })
                                    .then(blob => {
                                        // Add the same blob multiple times with unique filenames
                                        for (let q = 0; q < quantity; q++) {
                                            const baseFileName = `${rtoPrefix}${productName} ${gsm} ${size}${itemIdentifier} ${areaCode} W${width} H${height} ${orderIdSuffix}.png`;
                                            const uniqueFileName = getUniqueFileName(baseFileName);
                                            zip.file(uniqueFileName, blob);
                                        }
                                    })
                                    .catch(err => {
                                        console.warn(err.message);
                                    })
                            );
                        }
                    });
                }

                if (!hasAnyValidDesign) {
                    console.warn('No valid design URLs found for joggers:', { orderId: order.id, sku: item.sku });
                }
            });
        }

        try {
            // Wait for all fetch operations to complete
            await Promise.all(imageFetches);
            const content = await zip.generateAsync({ type: "blob" });
            saveAs(content, "joggers_designs.zip");
        } catch (error) {
            console.error("Failed to generate joggers ZIP:", error);
            alert("Failed to download one or more joggers design images.");
        }
    };



    const downloadFilteredOrdersExcel = () => {
        if (filteredOrders.length === 0) {
            alert('No orders to download');
            return;
        }

        // Prepare data for Excel
        const excelData = [];

        filteredOrders.forEach(order => {
            order.order_items.forEach((item, index) => {
                const productName = item.design?.productName || 'N/A';
                const unit = item.units || 'N/A';
                const printMethod = item.design?.printMethod || 'N/A';
                const gsm = item.design?.productGSM || 'N/A';
                const size = getSizeFromSKU(item.sku) || 'N/A';

                // Calculate print cost
                let printCost = 'N/A';
                if (item.RTOinventory === true) {
                    printCost = '₹0';
                } else if (item.design?.Printsizes) {
                    const frontWidth = item.design.Printsizes.front?.width;
                    const frontHeight = item.design.Printsizes.front?.height;
                    const backWidth = item.design.Printsizes.back?.width;
                    const backHeight = item.design.Printsizes.back?.height;

                    const frontCost = frontWidth && frontHeight
                        ? calculatePrintCost(frontWidth, frontHeight, productName, printMethod)
                        : 0;
                    const backCost = backWidth && backHeight
                        ? calculatePrintCost(backWidth, backHeight, productName, printMethod)
                        : 0;

                    const totalCost = (frontCost + backCost) * (item.units || 1);
                    printCost = `₹${totalCost}`;
                }

                const printSize = item.design?.Printsizes
                    ? `${(item.design?.Printsizes.front.width || 0).toFixed(1)} X ${(item.design?.Printsizes.front.height || 0).toFixed(1)} / ${(item.design?.Printsizes.back.width || 0).toFixed(1)} X ${(item.design?.Printsizes.back.height || 0).toFixed(1)}`
                    : 'N/A';

                excelData.push({
                    'Order ID': order.id,
                    'Brand Name': order.brandName,
                    'SKU': item.sku,
                    'Product Name': productName,
                    'Units': unit,
                    'Print Method': printMethod,
                    'GSM': gsm,
                    'Size': size,
                    'Print Cost': printCost,
                    'Print Size': printSize,
                    'Front Design URL': item.design?.frontDesign || '',
                    'Back Design URL': item.design?.backDesign || '',
                    'Front Mockup URL': item.design?.frontImage || '',
                    'Back Mockup URL': item.design?.backImage || '',
                    'Neck Labels': order.neckLabels ? "Yes" : "No",
                    'RTO Inventory': item.RTOinventory ? "Yes" : "No",
                    'Timestamp': order.timestamp ? order.timestamp.toDate().toLocaleString() : 'N/A',
                });
            });
        });

        // Create workbook and worksheet
        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.json_to_sheet(excelData);

        // Auto-size columns
        const colWidths = [];
        Object.keys(excelData[0] || {}).forEach((key, index) => {
            const maxLength = Math.max(
                key.length,
                ...excelData.map(row => String(row[key] || '').length)
            );
            colWidths[index] = { wch: Math.min(maxLength + 2, 50) };
        });
        ws['!cols'] = colWidths;

        // Add worksheet to workbook
        XLSX.utils.book_append_sheet(wb, ws, 'Shipped Orders');

        // Generate filename with current date
        const filename = `Shipped_Orders_${new Date().toISOString().slice(0, 10)}.xlsx`;

        // Download the file
        XLSX.writeFile(wb, filename);
    };



    // const handleSelectAll = (e) => {
    //     if (e.target.checked) {
    //       setSelectedOrders(filteredOrders.map(order => order.id));
    //     } else {
    //       setSelectedOrders([]);
    //     }
    //   };

    const handleSelectAll = useCallback((e) => {
        if (e.target.checked) {
            // Select all filtered orders
            const allOrderIds = filteredOrders.map(order => order.id);
            setSelectedOrders(allOrderIds);
        } else {
            // Deselect all
            setSelectedOrders([]);
        }
    }, [filteredOrders]);

    const getShippingButtonContent = (orderId) => {
        const state = shippingStates[orderId];

        if (!state) {
            return "Ship Now";
        }

        if (state.isLoading) {
            return (
                <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <span className="loading-spinner">⏳</span>
                    Processing...
                </span>
            );
        }

        if (state.success) {
            return (
                <span style={{ color: 'green' }}>
                    ✅ Shipped!
                </span>
            );
        }

        if (state.error) {
            return (
                <span style={{ color: 'red' }}>
                    ❌ Try Again
                </span>
            );
        }

        return "Ship Now";
    };


    const shippedOrderCount = filteredOrders.filter(order => order.shipping_status === 'shipped').length;

    return (
        <div className="orders-container">
            <header className='header'>
                <div className="logo">
                    <Link to='https://me.unitee.in'>
                        <img src="mev.png" alt="Logo" className='logo' />
                    </Link>
                </div>
            </header>
            <h3>Total Confirmed Orders: {filteredOrders.length}</h3>  {/* Total filtered orders */}
            <h3>Shipped Orders: {shippedOrderCount}</h3>  {/* Shipped orders count */}
            <div className="filters-row">
                <div>
                    <label htmlFor="brandFilter">Filter by Brand: </label>
                    <select id="brandFilter" value={selectedBrand} onChange={(e) => setSelectedBrand(e.target.value)}>
                        <option value="all">All Brands</option>
                        {[...new Set(orders.map(order => order.brandName))].map((brand, index) => (
                            <option key={index} value={brand}>{brand}</option>
                        ))}
                    </select>
                </div>

                <div>
                    <label htmlFor="orderTypeFilter">Filter by Order Type: </label>
                    <select id="orderTypeFilter" onChange={(e) => setOrderType(e.target.value)}>
                        <option value="all">All Orders</option>
                        <option value="singleitem">Single Item Orders</option>
                        <option value="multiitem">Multi Item Orders</option>
                        <option value="branding">Branding Orders</option>
                        <option value="rto">RTO Orders</option>
                        <option value="sleeves">Sleeves Orders</option>
                        <option value="joggers">Joggers Order</option>
                        <option value="blanks">Blanks Order</option>
                    </select>
                </div>


                <div>
                    <label htmlFor="gsmFilter">Filter by GSM: </label>
                    <select id="gsmFilter" value={selectedGSM} onChange={(e) => setSelectedGSM(e.target.value)}>
                        <option value="all">All GSM</option>
                        {[...new Set(orders.flatMap(order =>
                            order.order_items?.map(item => item.design?.productGSM).filter(gsm => gsm)
                        ))].sort((a, b) => a - b).map((gsm, index) => (
                            <option key={index} value={gsm}>{gsm}</option>
                        ))}
                    </select>
                </div>

                <div>
                    <label htmlFor="PrintMethodFilter">Filter by Print Method: </label>
                    <select id="PrintMethodFilter" value={selectedPrintMethod} onChange={(e) => setSelectedPrintMethod(e.target.value)}>
                        <option value="all">All Print Methods</option>
                        {/* Dynamically create options based on unique print methods */}
                        {[...new Set(orders.flatMap(order =>
                            order.order_items?.flatMap(item => item.design?.printMethod)
                        ))].map((printMethod, index) => (
                            <option key={index} value={printMethod || 'all'}>{printMethod || 'Unknown'}</option>
                        ))}
                    </select>
                </div>

                <div>
                    <label htmlFor="productFilter">Filter by Product Name: </label>
                    <select id="productFilter" value={selectedProduct} onChange={(e) => setSelectedProduct(e.target.value)}>
                        <option value="all">All Products</option>
                        {[...new Set(orders.flatMap(order => order.order_items.map(item => item.design?.productName || item.design.variantData?.productName)))].map((product, index) => (
                            <option key={index} value={product}>{product}</option>
                        ))}
                    </select>
                </div>
                <div>
                    <label htmlFor="dateFilter">Filter by Date: </label>
                    <input type="date" id="dateFilter" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} />
                </div>
                <div>
                    <label htmlFor="sizeFilter">Filter by Size: </label>
                    <select id="sizeFilter" onChange={(e) => setSortBySize(e.target.value)}>
                        <option value="none">All Sizes</option>
                        {uniqueSizes.map((size, index) => (
                            <option key={index} value={size}>{size}</option>
                        ))}
                    </select>
                </div>



                <div>
                    <label htmlFor="printSideFilter">Filter by Print Side: </label>
                    <select id="printSideFilter" value={printSideFilter} onChange={(e) => setPrintSideFilter(e.target.value)}>
                        <option value="both">Both</option>
                        <option value="front">Front Print</option>
                        <option value="back">Back Print</option>
                        <option value="all">All</option>
                    </select>
                </div>


                {/* The Shipped Orders button goes here */}
                <Link to="/shippedorders">
                    <button className="shipped-orders-btn">Shipped Orders</button>
                </Link>

                {/* <Link to="/packaging">
        <button className="shipped-orders-btn">Packaging</button>
    </Link> */}

                <Link to="/RTOdelivered">
                    <button className="shipped-orders-btn">Return Orders</button>
                </Link>

                <Link to="/pickup-exception">
                    <button className="shipped-orders-btn">Pickup Exception</button>
                </Link>
            </div>


            {/* Pre-cache status indicator */}
{precacheStatus.total > 0 && (
    <span style={{
        marginLeft: '10px',
        fontSize: '12px',
        padding: '4px 10px',
        borderRadius: '4px',
        backgroundColor: precacheStatus.ready === precacheStatus.total ? '#e8f5e9' : '#fff3e0',
        color: precacheStatus.ready === precacheStatus.total ? '#2e7d32' : '#e65100'
    }}>
        {precacheStatus.ready === precacheStatus.total
            ? `⚡ All ${precacheStatus.total} orders pre-cached — instant download ready`
            : `⏳ ${precacheStatus.ready}/${precacheStatus.total} orders pre-cached`
        }
    </span>
)}

<button
    onClick={async () => {
        try {
            await axios.post('http://localhost:8080/api/build-master-zip');
            alert('Master ZIP build started! This runs in background. Check back in a few minutes.');
        } catch (err) {
            alert('Failed: ' + err.message);
        }
    }}
    style={{
        padding: '4px 12px',
        fontSize: '12px',
        backgroundColor: '#e91e63',
        color: 'white',
        border: 'none',
        borderRadius: '4px',
        cursor: 'pointer',
        marginLeft: '8px'
    }}
>
    🏗️ Build Master ZIP
</button>

{/* Precache Status Bar */}
<div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8, fontSize: 13 }}>
    <div style={{ flex: 1, background: '#e5e7eb', borderRadius: 6, height: 8, overflow: 'hidden' }}>
        <div style={{
            width: `${orders.length > 0 ? Math.round((precacheStats.done / orders.length) * 100) : 0}%`,
            background: masterZip.status === 'ready' ? '#22c55e' : '#3b82f6',
            height: '100%', transition: 'width 0.5s'
        }} />
    </div>
    <span style={{ whiteSpace: 'nowrap', color: '#6b7280' }}>
        {precacheStats.done}/{orders.length} pre-cached
        {precacheStats.processing > 0 && ` · ${precacheStats.processing} building...`}
        {masterZip.status === 'ready' && ` · ✅ Master ZIP ready (${masterZip.count} orders)`}
        {masterZip.status === 'building' && ` · 🔄 Master ZIP building...`}
    </span>
</div>

<button
    onClick={handleDesignDownload}
    className="download-btn"
    disabled={isDownloading}
    style={{ marginLeft: "10px", backgroundColor: "#000", color: "white" }}
>
    {isDownloading && downloadJobId?.startsWith('zip_') ? (
        downloadProgress.total > 0
            ? `Processing... ${downloadProgress.current}/${downloadProgress.total}`
            : 'Starting...'
    ) : 'Design Download'}
</button>

<button
    onClick={handleDesignDownload2}
    className="download-btn"
    disabled={isDownloading}
    style={{ marginLeft: "10px", backgroundColor: "#3462eb", color: "white" }}
>
    {isDownloading && downloadJobId?.startsWith('zip2_') ? (
        downloadProgress.total > 0
            ? `Processing... ${downloadProgress.current}/${downloadProgress.total}`
            : 'Starting...'
    ) : 'Design Download 2'}
</button>


<button onClick={handleJoggersDesignDownload} className="download-btn" 
style={{ marginLeft: "10px",
        backgroundColor: "#000",
        color: "white",
     }}
>
  Joggers Download
</button>


            <button
                onClick={handleBulkShipNow}
                disabled={selectedOrders.length === 0 || isBulkShipping}
                style={{
                    marginLeft: "10px",
                    padding: "8px 16px",
                    backgroundColor: selectedOrders.length === 0 || isBulkShipping ? "#ccc" : "#ff6b35",
                    color: "white",
                    border: "none",
                    borderRadius: "4px",
                    cursor: selectedOrders.length === 0 || isBulkShipping ? "not-allowed" : "pointer",
                    position: 'relative'
                }}
                title={selectedOrders.length === 0 ? "Select orders to enable bulk shipping" : `Ship ${selectedOrders.length} selected orders`}
            >
                {isBulkShipping ? (
                    <span>
                        Shipping... ({bulkProgress.current}/{bulkProgress.total})
                    </span>
                ) : (
                    <span>Bulk Ship Now ({selectedOrders.length})</span>
                )}
            </button>

            <button
                onClick={downloadStockPDF}
                style={{
                    marginLeft: "10px",
                    padding: "8px 16px",
                    backgroundColor: "#dc3545",
                    color: "white",
                    border: "none",
                    borderRadius: "4px",
                    cursor: "pointer"
                }}
            >
                Download PDF Stock
            </button>

            <button
                onClick={downloadFilteredOrdersExcel}
                style={{
                    marginLeft: "10px",
                    padding: "8px 16px",
                    backgroundColor: "#28a745",
                    color: "white",
                    border: "none",
                    borderRadius: "4px",
                    cursor: "pointer"
                }}
            >
                Download Excel
            </button>

            {loading && (
    <div style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        backgroundColor: 'rgba(0,0,0,0.8)',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        zIndex: 999,
        color: 'white'
    }}>
        <div style={{
            backgroundColor: 'white',
            color: 'black',
            padding: '30px',
            borderRadius: '8px',
            textAlign: 'center',
            minWidth: '300px'
        }}>
            <h3>Loading Orders...</h3>
            <p>Please wait while we fetch the orders</p>
            <div style={{
                width: '100%',
                height: '20px',
                backgroundColor: '#f0f0f0',
                borderRadius: '10px',
                overflow: 'hidden',
                marginTop: '10px'
            }}>
                <div style={{
                    width: `${loadingProgress}%`,
                    height: '100%',
                    backgroundColor: '#2196F3',
                    transition: 'width 0.3s ease'
                }}></div>
            </div>
            <p style={{ marginTop: '10px', fontSize: '18px', fontWeight: 'bold', color: '#2196F3' }}>
                {loadingProgress}%
            </p>
        </div>
    </div>
)}


<table className="orders-table">
    <thead>
        <tr>
        <th>
            <input
              type="checkbox"
              checked={filteredOrders.length > 0 && selectedOrders.length === filteredOrders.length}
              onChange={handleSelectAll}
              title="Select All Orders"
              disabled={isBulkShipping}
            />
          </th>
            <th>Order ID</th>
            <th>Brand Name</th>
            <th>Product Name</th>
            <th>Units</th>
            <th>Front Print Method</th>
            <th>Back Print Method</th>
            <th>Print Profile</th>
            <th>GSM</th>
            <th>Neck Label</th>
            <th>Packaging</th>
            <th>Size</th>
            <th>Print Size</th>
            <th>Print Cost</th>
            <th>Front Design (Mockup)</th>
            <th>Back Design (Mockup)</th>
            <th>Left Sleeve (Mockup)</th>
            <th>Right Sleeve (Mockup)</th>
            <th>Left Hood (Mockup)</th>
            <th>Right Hood (Mockup)</th>
            <th>Front Design (File)</th>
            <th>Back Design (File)</th>
            <th>Left Sleeve (File)</th>
            <th>Right Sleeve (File)</th>
            <th>Left Hood (File)</th>
            <th>Right Hood (File)</th>
            <th>Neck Labels</th>
            <th>Timestamp</th>
            <th>Actions</th>
        </tr>
    </thead>
    <tbody>
{filteredOrders.map((order) => {
    // Find ALL branding details for this specific brand
    const orderBrandingDetails = brandingDetails.filter(
        branding => branding.brandName === order.brandName
    );
    
    // Replace the neckLabelImages definition around line 1800
const neckLabelImages = order.neckLabels && orderBrandingDetails.length > 0 ? (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
        {orderBrandingDetails.map((branding, idx) => (
            branding.Neck_label ? (
                <img 
                    key={idx}
                    src={branding.Neck_label} 
                    alt={`Neck Label ${idx + 1}`} 
                    style={{ width: '50px', height: 'auto', cursor: 'pointer', border: '1px solid black' }} 
                    onClick={() => openModal(branding.Neck_label)} 
                />
            ) : null
        ))}
    </div>
) : '';

                        // const isRTO = order.order_items?.some(item => item.RTOinventory === true);

                        // Check if all items inside order_items have RTOinventory: true
                        const isRTO = order.order_items?.length > 0 && order.order_items.every(item => item.RTOinventory === true);
                        const orderState = shippingStates[order.id];

                        return order.order_items.map((item, index) => {
                            const productName = item.design?.productName || item.design.variantData?.productName || 'N/A';
                            const unit = item.units || 'N/A';
                            // const printMethod = item.design?.printMethod || 'N/A';

                            const frontPrintMethod = item.design?.frontPrintMethod || 'N/A';
                            const backPrintMethod = item.design?.backPrintMethod || 'N/A';

                            const stylePrintMethod = (method) => {
                                if (method === 'DTF' || method === 'DTF Epson') {
                                    return (
                                        <span style={{ color: 'red', fontWeight: 800 }}>
                                            {method}
                                        </span>
                                    );
                                }
                                return method;
                            };


                            const gsm = item.design?.productGSM || 'N/A';
                            const size = getSizeFromSKU(item.sku) || 'N/A';
                            // const printSize = item.design?.Printsizes ? `${(item.design?.Printsizes.front.width).toFixed(1)} X ${(item.design?.Printsizes.front.height).toFixed(1)} / ${(item.design?.Printsizes.back.width).toFixed(1)} X ${(item.design?.Printsizes.back.height).toFixed(1)}` : 'N/A';


                            // Left Sleeve Design Display Logic
                            // const leftSleeveDesign = item.design?.leftSleeveDesign ? (
                            //     <img 
                            //         src={item.design.leftSleeveDesign} 
                            //         alt="Left Sleeve Design File" 
                            //         style={{ width: '50px', height: 'auto', cursor: 'pointer', border: '1px solid black' }} 
                            //         onClick={() => openModal(item.design.leftSleeveDesign)} 
                            //     />
                            // ) : '';


                            const leftSleeveDesign = (() => {
                                // Check for new structure (upper/lower)
                                const upperDesign = item.design?.leftSleeveUpperDesign;
                                const lowerDesign = item.design?.leftSleeveLowerDesign;

                                // Check for old structure (single design)
                                const singleDesign = item.design?.leftSleeveDesign;

                                // If new structure exists
                                if (upperDesign || lowerDesign) {
                                    return (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                                            {upperDesign && (
                                                <img
                                                    src={upperDesign}
                                                    alt="Left Sleeve Upper Design"
                                                    title="Left Sleeve Upper"
                                                    style={{ width: '50px', height: 'auto', cursor: 'pointer', border: '1px solid black' }}
                                                    onClick={() => openModal(upperDesign)}
                                                />
                                            )}
                                            {lowerDesign && (
                                                <img
                                                    src={lowerDesign}
                                                    alt="Left Sleeve Lower Design"
                                                    title="Left Sleeve Lower"
                                                    style={{ width: '50px', height: 'auto', cursor: 'pointer', border: '1px solid black' }}
                                                    onClick={() => openModal(lowerDesign)}
                                                />
                                            )}
                                        </div>
                                    );
                                }

                                // Fall back to old structure
                                if (singleDesign) {
                                    return (
                                        <img
                                            src={singleDesign}
                                            alt="Left Sleeve Design File"
                                            style={{ width: '50px', height: 'auto', cursor: 'pointer', border: '1px solid black' }}
                                            onClick={() => openModal(singleDesign)}
                                        />
                                    );
                                }

                                return '';
                            })();


                            // Right Sleeve Design Display Logic
                            // const rightSleeveDesign = item.design?.rightSleeveDesign ? (
                            //     <img 
                            //         src={item.design.rightSleeveDesign} 
                            //         alt="Right Sleeve Design File" 
                            //         style={{ width: '50px', height: 'auto', cursor: 'pointer', border: '1px solid black' }} 
                            //         onClick={() => openModal(item.design.rightSleeveDesign)} 
                            //     />
                            // ) : '';

                            const rightSleeveDesign = (() => {
                                // Check for new structure (upper/lower)
                                const upperDesign = item.design?.rightSleeveUpperDesign;
                                const lowerDesign = item.design?.rightSleeveLowerDesign;

                                // Check for old structure (single design)
                                const singleDesign = item.design?.rightSleeveDesign;

                                // If new structure exists
                                if (upperDesign || lowerDesign) {
                                    return (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                                            {upperDesign && (
                                                <img
                                                    src={upperDesign}
                                                    alt="Right Sleeve Upper Design"
                                                    title="Right Sleeve Upper"
                                                    style={{ width: '50px', height: 'auto', cursor: 'pointer', border: '1px solid black' }}
                                                    onClick={() => openModal(upperDesign)}
                                                />
                                            )}
                                            {lowerDesign && (
                                                <img
                                                    src={lowerDesign}
                                                    alt="Right Sleeve Lower Design"
                                                    title="Right Sleeve Lower"
                                                    style={{ width: '50px', height: 'auto', cursor: 'pointer', border: '1px solid black' }}
                                                    onClick={() => openModal(lowerDesign)}
                                                />
                                            )}
                                        </div>
                                    );
                                }

                                // Fall back to old structure
                                if (singleDesign) {
                                    return (
                                        <img
                                            src={singleDesign}
                                            alt="Right Sleeve Design File"
                                            style={{ width: '50px', height: 'auto', cursor: 'pointer', border: '1px solid black' }}
                                            onClick={() => openModal(singleDesign)}
                                        />
                                    );
                                }

                                return '';
                            })();



                            const leftHoodDesign = item.design?.leftHoodDesign ? (
                                <img
                                    src={item.design.leftHoodDesign}
                                    alt="Left Sleeve Design File"
                                    style={{ width: '50px', height: 'auto', cursor: 'pointer', border: '1px solid black' }}
                                    onClick={() => openModal(item.design.leftHoodDesign)}
                                />
                            ) : '';


                            const rightHoodDesign = item.design?.rightHoodDesign ? (
                                <img
                                    src={item.design.rightHoodDesign}
                                    alt="Left Sleeve Design File"
                                    style={{ width: '50px', height: 'auto', cursor: 'pointer', border: '1px solid black' }}
                                    onClick={() => openModal(item.design.rightHoodDesign)}
                                />
                            ) : '';

                            const printSize = (() => {
                                // Check if old Printsizes structure exists
                                if (item.design?.Printsizes?.front && item.design?.Printsizes?.back) {
                                    const frontWidth = Number(item.design.Printsizes.front.width);
                                    const frontHeight = Number(item.design.Printsizes.front.height);
                                    const backWidth = Number(item.design.Printsizes.back.width);
                                    const backHeight = Number(item.design.Printsizes.back.height);
                                    const leftSleeveWidth = item.design.Printsizes.leftSleeve?.width;
                                    const leftSleeveHeight = item.design.Printsizes.leftSleeve?.height;
                                    const rightSleeveWidth = item.design.Printsizes.rightSleeve?.width;
                                    const rightSleeveHeight = item.design.Printsizes.rightSleeve?.height;
                                    const rightHoodWidth = item.design.Printsizes.rightHood?.width;
                                    const rightHoodHeight = item.design.Printsizes.rightHood?.height;
                                    const leftHoodWidth = item.design.Printsizes.leftHood?.width;
                                    const leftHoodHeight = item.design.Printsizes.leftHood?.height;

                                    const frontLeftWidth = item.design.Printsizes.frontLeft?.width;
                                    const frontLeftHeight = item.design.Printsizes.frontLeft?.height;
                                    const frontRightWidth = item.design.Printsizes.frontRight?.width;
                                    const frontRightHeight = item.design.Printsizes.frontRight?.height;

                                    // Check if it's a zipper hoodie with DTF front left/right
                                    const isZipperHoodieDTF = productName?.includes('Hoodie') &&
                                        frontPrintMethod === 'DTF' &&
                                        (!isNaN(frontLeftWidth) || !isNaN(frontRightWidth));

                                    if (!isNaN(frontWidth) && !isNaN(frontHeight) &&
                                        !isNaN(backWidth) && !isNaN(backHeight)) {
                                        return (
                                            <>
                                                {isZipperHoodieDTF ? (
                                                    <>
                                                        {/* Show front left and front right separately for zipper hoodie */}
                                                        {!isNaN(frontLeftWidth) && !isNaN(frontLeftHeight) && (
                                                            <>
                                                                <span style={{ color: 'red', fontWeight: 'bold' }}>FL</span>: {frontLeftWidth.toFixed(1)} X {frontLeftHeight.toFixed(1)}
                                                            </>
                                                        )}
                                                        {!isNaN(frontRightWidth) && !isNaN(frontRightHeight) && (
                                                            <>
                                                                {!isNaN(frontLeftWidth) && " / "}
                                                                <span style={{ color: 'blue', fontWeight: 'bold' }}>FR</span>: {frontRightWidth.toFixed(1)} X {frontRightHeight.toFixed(1)}
                                                            </>
                                                        )}
                                                    </>
                                                ) : (
                                                    <>
                                                        <span style={{ color: 'red', fontWeight: 'bold' }}>F</span>: {frontWidth.toFixed(1)} X {frontHeight.toFixed(1)}
                                                    </>
                                                )}
                                                {" / "}
                                                <span style={{ color: 'blue', fontWeight: 'bold' }}>B</span>: {backWidth.toFixed(1)} X {backHeight.toFixed(1)}

                                                {/* Add left sleeve if it exists */}
                                                {!isNaN(leftSleeveWidth) && !isNaN(leftSleeveHeight) && (
                                                    <>
                                                        {" / "}
                                                        <span style={{ color: 'red', fontWeight: 'bold' }}>LS</span>: {leftSleeveWidth.toFixed(1)} X {leftSleeveHeight.toFixed(1)}
                                                    </>
                                                )}

                                                {/* Add right sleeve if it exists */}
                                                {!isNaN(rightSleeveWidth) && !isNaN(rightSleeveHeight) && (
                                                    <>
                                                        {" / "}
                                                        <span style={{ color: 'red', fontWeight: 'bold' }}>RS</span>: {rightSleeveWidth.toFixed(1)} X {rightSleeveHeight.toFixed(1)}
                                                    </>
                                                )}

                                                {!isNaN(leftHoodWidth) && !isNaN(leftHoodHeight) && (
                                                    <>
                                                        {" / "}
                                                        <span style={{ color: 'red', fontWeight: 'bold' }}>LH</span>: {leftHoodWidth.toFixed(1)} X {leftHoodHeight.toFixed(1)}
                                                    </>
                                                )}

                                                {/* Add right hood if it exists */}
                                                {!isNaN(rightHoodWidth) && !isNaN(rightHoodHeight) && (
                                                    <>
                                                        {" / "}
                                                        <span style={{ color: 'red', fontWeight: 'bold' }}>RH</span>: {rightHoodWidth.toFixed(1)} X {rightHoodHeight.toFixed(1)}
                                                    </>
                                                )}
                                            </>
                                        );
                                    }

                                }

                                // Check if new printSizes structure exists
                                if (item.design?.Printsizes) {
                                    const sizeElements = [];

                                    // Front sizes
                                    if (item.design.Printsizes.front) {
                                        const frontSizes = [];

                                        if (item.design.Printsizes.front.frontLeftFull) {
                                            const width = Number(item.design.Printsizes.front.frontLeftFull.width);
                                            const height = Number(item.design.Printsizes.front.frontLeftFull.height);
                                            if (!isNaN(width) && !isNaN(height)) {
                                                frontSizes.push(
                                                    <span key="flf">
                                                        <span style={{ color: 'red', fontWeight: 'bold' }}>FLF</span>: {width.toFixed(1)} X {height.toFixed(1)}
                                                    </span>
                                                );
                                            }
                                        }
                                        if (item.design.Printsizes.front.frontLeftLogo) {
                                            const width = Number(item.design.Printsizes.front.frontLeftLogo.width);
                                            const height = Number(item.design.Printsizes.front.frontLeftLogo.height);
                                            if (!isNaN(width) && !isNaN(height)) {
                                                frontSizes.push(
                                                    <span key="fll">
                                                        <span style={{ color: 'red', fontWeight: 'bold' }}>FLL</span>: {width.toFixed(1)} X {height.toFixed(1)}
                                                    </span>
                                                );
                                            }
                                        }
                                        if (item.design.Printsizes.front.frontRightFull) {
                                            const width = Number(item.design.Printsizes.front.frontRightFull.width);
                                            const height = Number(item.design.Printsizes.front.frontRightFull.height);
                                            if (!isNaN(width) && !isNaN(height)) {
                                                frontSizes.push(
                                                    <span key="frf">
                                                        <span style={{ color: 'red', fontWeight: 'bold' }}>FRF</span>: {width.toFixed(1)} X {height.toFixed(1)}
                                                    </span>
                                                );
                                            }
                                        }
                                        if (item.design.Printsizes.front.frontRightLogo) {
                                            const width = Number(item.design.Printsizes.front.frontRightLogo.width);
                                            const height = Number(item.design.Printsizes.front.frontRightLogo.height);
                                            if (!isNaN(width) && !isNaN(height)) {
                                                frontSizes.push(
                                                    <span key="frl">
                                                        <span style={{ color: 'red', fontWeight: 'bold' }}>FRL</span>: {width.toFixed(1)} X {height.toFixed(1)}
                                                    </span>
                                                );
                                            }
                                        }

                                        if (frontSizes.length > 0) {
                                            sizeElements.push(
                                                <div key="front">
                                                    <span style={{ fontWeight: 'bold' }}>Front</span>: {frontSizes.map((size, index) => (
                                                        <span key={index}>
                                                            {size}
                                                            {index < frontSizes.length - 1 ? ', ' : ''}
                                                        </span>
                                                    ))}
                                                </div>
                                            );
                                        }
                                    }

                                    // Back sizes
                                    if (item.design.Printsizes.back) {
                                        const backSizes = [];

                                        if (item.design.Printsizes.back.backLeftFull) {
                                            const width = Number(item.design.Printsizes.back.backLeftFull.width);
                                            const height = Number(item.design.Printsizes.back.backLeftFull.height);
                                            if (!isNaN(width) && !isNaN(height)) {
                                                backSizes.push(
                                                    <span key="blf">
                                                        <span style={{ color: 'blue', fontWeight: 'bold' }}>BLF</span>: {width.toFixed(1)} X {height.toFixed(1)}
                                                    </span>
                                                );
                                            }
                                        }
                                        if (item.design.Printsizes.back.backRightFull) {
                                            const width = Number(item.design.Printsizes.back.backRightFull.width);
                                            const height = Number(item.design.Printsizes.back.backRightFull.height);
                                            if (!isNaN(width) && !isNaN(height)) {
                                                backSizes.push(
                                                    <span key="brf">
                                                        <span style={{ color: 'blue', fontWeight: 'bold' }}>BRF</span>: {width.toFixed(1)} X {height.toFixed(1)}
                                                    </span>
                                                );
                                            }
                                        }
                                        if (item.design.Printsizes.back.backBumArea) {
                                            const width = Number(item.design.Printsizes.back.backBumArea.width);
                                            const height = Number(item.design.Printsizes.back.backBumArea.height);
                                            if (!isNaN(width) && !isNaN(height)) {
                                                backSizes.push(
                                                    <span key="bba">
                                                        <span style={{ color: 'blue', fontWeight: 'bold' }}>BBA</span>: {width.toFixed(1)} X {height.toFixed(1)}
                                                    </span>
                                                );
                                            }
                                        }

                                        if (backSizes.length > 0) {
                                            sizeElements.push(
                                                <div key="back">
                                                    <span style={{ fontWeight: 'bold' }}>Back</span>: {backSizes.map((size, index) => (
                                                        <span key={index}>
                                                            {size}
                                                            {index < backSizes.length - 1 ? ', ' : ''}
                                                        </span>
                                                    ))}
                                                </div>
                                            );
                                        }
                                    }


                                    if (item.design.Printsizes.leftSleeve) {
                                        const leftSleeveSizes = [];

                                        const width = Number(item.design.Printsizes.leftSleeve.width);
                                        const height = Number(item.design.Printsizes.leftSleeve.height);
                                        if (!isNaN(width) && !isNaN(height)) {
                                            leftSleeveSizes.push(
                                                <span key="ls">
                                                    <span style={{ color: 'green', fontWeight: 'bold' }}>LS</span>: {width.toFixed(1)} X {height.toFixed(1)}
                                                </span>
                                            );
                                        }

                                        if (leftSleeveSizes.length > 0) {
                                            sizeElements.push(
                                                <div key="leftSleeve">
                                                    <span style={{ fontWeight: 'bold' }}>Left Sleeve</span>: {leftSleeveSizes}
                                                </div>
                                            );
                                        }
                                    }

                                    // Right Sleeve sizes
                                    if (item.design.Printsizes.rightSleeve) {
                                        const rightSleeveSizes = [];

                                        const width = Number(item.design.Printsizes.rightSleeve.width);
                                        const height = Number(item.design.Printsizes.rightSleeve.height);
                                        if (!isNaN(width) && !isNaN(height)) {
                                            rightSleeveSizes.push(
                                                <span key="rs">
                                                    <span style={{ color: 'purple', fontWeight: 'bold' }}>RS</span>: {width.toFixed(1)} X {height.toFixed(1)}
                                                </span>
                                            );
                                        }

                                        if (rightSleeveSizes.length > 0) {
                                            sizeElements.push(
                                                <div key="rightSleeve">
                                                    <span style={{ fontWeight: 'bold' }}>Right Sleeve</span>: {rightSleeveSizes}
                                                </div>
                                            );
                                        }
                                    }


                                    if (item.design.Printsizes.leftHood) {
                                        const leftHoodSizes = [];

                                        const width = Number(item.design.Printsizes.leftHood.width);
                                        const height = Number(item.design.Printsizes.leftHood.height);
                                        if (!isNaN(width) && !isNaN(height)) {
                                            leftHoodSizes.push(
                                                <span key="ls">
                                                    <span style={{ color: 'green', fontWeight: 'bold' }}>LS</span>: {width.toFixed(1)} X {height.toFixed(1)}
                                                </span>
                                            );
                                        }

                                        if (leftHoodSizes.length > 0) {
                                            sizeElements.push(
                                                <div key="leftHood">
                                                    <span style={{ fontWeight: 'bold' }}>Left Sleeve</span>: {leftHoodSizes}
                                                </div>
                                            );
                                        }
                                    }

                                    // Right Sleeve sizes
                                    if (item.design.Printsizes.rightHood) {
                                        const rightHoodSizes = [];

                                        const width = Number(item.design.Printsizes.rightHood.width);
                                        const height = Number(item.design.Printsizes.rightHood.height);
                                        if (!isNaN(width) && !isNaN(height)) {
                                            rightHoodSizes.push(
                                                <span key="rs">
                                                    <span style={{ color: 'purple', fontWeight: 'bold' }}>RS</span>: {width.toFixed(1)} X {height.toFixed(1)}
                                                </span>
                                            );
                                        }

                                        if (rightHoodSizes.length > 0) {
                                            sizeElements.push(
                                                <div key="rightSleeve">
                                                    <span style={{ fontWeight: 'bold' }}>Right Sleeve</span>: {rightHoodSizes}
                                                </div>
                                            );
                                        }
                                    }


                                    return sizeElements.length > 0 ? (
                                        <div>
                                            {sizeElements.map((element, index) => (
                                                <div key={index}>{element}</div>
                                            ))}
                                        </div>
                                    ) : 'N/A';
                                }

                                return 'N/A';
                            })();

                            const frontImage = (item.design?.frontImage || item.design.variantData?.images.front) ? (
                                <img
                                    src={item.design?.frontImage || item.design.variantData?.images.front}
                                    alt="Front Mockup"
                                    style={{ width: '50px', height: 'auto' }}
                                    onClick={() => openModal(item.design?.frontImage || item.design.variantData?.images.front)}
                                />
                            ) : '';

                            const backImage = (item.design?.backImage || item.design.variantData?.images.back) ? (
                                <img
                                    src={item.design?.backImage || item.design.variantData?.images.back}
                                    alt="Front Mockup"
                                    style={{ width: '50px', height: 'auto' }}
                                    onClick={() => openModal(item.design?.backImage || item.design.variantData?.images.back)}
                                />
                            ) : '';


                            const leftImage = item.design?.leftImage ? (
                                <img src={item.design.leftImage} alt="Front Mockup" style={{ width: '50px', height: 'auto' }} onClick={() => openModal(item.design.leftImage)} />
                            ) : '';

                            const rightImage = item.design?.rightImage ? (
                                <img src={item.design.rightImage} alt="Back Mockup" style={{ width: '50px', height: 'auto' }} onClick={() => openModal(item.design.rightImage)} />
                            ) : '';

                            const leftHood = item.design?.leftHood ? (
                                <img src={item.design.leftHood} alt="Front Mockup" style={{ width: '50px', height: 'auto' }} onClick={() => openModal(item.design.leftHood)} />
                            ) : '';

                            const rightHood = item.design?.rightHood ? (
                                <img src={item.design.rightHood} alt="Back Mockup" style={{ width: '50px', height: 'auto' }} onClick={() => openModal(item.design.rightHood)} />
                            ) : '';


                            // Front Design Display Logic
                            const frontDesign = (() => {
                                // Check if it's a zipper hoodie with DTF and has frontLeft/frontRight designs
                                const isZipperHoodieDTF = productName?.includes('Hoodie') &&
                                    frontPrintMethod === 'DTF';

                                if (isZipperHoodieDTF) {
                                    const frontLeftUrl = item.design?.frontLeftDesign;
                                    const frontRightUrl = item.design?.frontRightDesign;

                                    // Helper to check if URL is valid
                                    const isValidDesignUrl = (url) => {
                                        return url &&
                                            typeof url === 'string' &&
                                            url.startsWith('http') &&
                                            !url.includes('undefined') &&
                                            !url.includes('null') &&
                                            url.trim() !== '';
                                    };

                                    const hasLeftDesign = isValidDesignUrl(frontLeftUrl);
                                    const hasRightDesign = isValidDesignUrl(frontRightUrl);

                                    // Show only what's available
                                    if (hasLeftDesign || hasRightDesign) {
                                        return (
                                            <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                                                {hasLeftDesign && (
                                                    <img
                                                        src={frontLeftUrl}
                                                        alt="Front Left"
                                                        title="Front Left"
                                                        style={{ width: '50px', height: 'auto', cursor: 'pointer', border: '1px solid red' }}
                                                        onClick={() => openModal(frontLeftUrl)}
                                                    />
                                                )}
                                                {hasRightDesign && (
                                                    <img
                                                        src={frontRightUrl}
                                                        alt="Front Right"
                                                        title="Front Right"
                                                        style={{ width: '50px', height: 'auto', cursor: 'pointer', border: '1px solid blue' }}
                                                        onClick={() => openModal(frontRightUrl)}
                                                    />
                                                )}
                                            </div>
                                        );
                                    }
                                }

                                // Check if frontDesign is a string (old structure)
                                if (item.design?.frontDesign && typeof item.design.frontDesign === 'string') {
                                    return (
                                        <img
                                            src={item.design.frontDesign || 'NA'}
                                            alt="Front Design File"
                                            style={{ width: '50px', height: 'auto', cursor: 'pointer', border: '1px solid black' }}
                                            onClick={() => openModal(item.design.frontDesign)}
                                        />
                                    );
                                }

                                // Check if frontDesign is an object (new structure - joggers)
                                if (item.design?.frontDesign && typeof item.design.frontDesign === 'object') {
                                    return (
                                        <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                                            {item.design.frontDesign.frontLeftFull && (
                                                <img
                                                    src={item.design.frontDesign.frontLeftFull}
                                                    alt="Front Left Full"
                                                    title="Front Left Full"
                                                    style={{ width: '50px', height: 'auto', cursor: 'pointer', border: '1px solid black' }}
                                                    onClick={() => openModal(item.design.frontDesign.frontLeftFull)}
                                                />
                                            )}
                                            {item.design.frontDesign.frontLeftLogo && (
                                                <img
                                                    src={item.design.frontDesign.frontLeftLogo}
                                                    alt="Front Left Logo"
                                                    title="Front Left Logo"
                                                    style={{ width: '50px', height: 'auto', cursor: 'pointer', border: '1px solid black' }}
                                                    onClick={() => openModal(item.design.frontDesign.frontLeftLogo)}
                                                />
                                            )}
                                            {item.design.frontDesign.frontRightFull && (
                                                <img
                                                    src={item.design.frontDesign.frontRightFull}
                                                    alt="Front Right Full"
                                                    title="Front Right Full"
                                                    style={{ width: '50px', height: 'auto', cursor: 'pointer', border: '1px solid black' }}
                                                    onClick={() => openModal(item.design.frontDesign.frontRightFull)}
                                                />
                                            )}
                                            {item.design.frontDesign.frontRightLogo && (
                                                <img
                                                    src={item.design.frontDesign.frontRightLogo}
                                                    alt="Front Right Logo"
                                                    title="Front Right Logo"
                                                    style={{ width: '50px', height: 'auto', cursor: 'pointer', border: '1px solid black' }}
                                                    onClick={() => openModal(item.design.frontDesign.frontRightLogo)}
                                                />
                                            )}
                                        </div>
                                    );
                                }

                                return '';
                            })();

                            // Back Design Display Logic
                            const backDesign = (() => {
                                // Check if backDesign is a string (old structure)
                                if (item.design?.backDesign && typeof item.design.backDesign === 'string') {
                                    return (
                                        <img
                                            src={item.design.backDesign || 'NA'}
                                            alt="Back Design File"
                                            style={{ width: '50px', height: 'auto', cursor: 'pointer', border: '1px solid black' }}
                                            onClick={() => openModal(item.design.backDesign)}
                                        />
                                    );
                                }

                                // Check if backDesign is an object (new structure)
                                if (item.design?.backDesign && typeof item.design.backDesign === 'object') {
                                    return (
                                        <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                                            {item.design.backDesign.backLeftFull && (
                                                <img
                                                    src={item.design.backDesign.backLeftFull}
                                                    alt="Back Left Full"
                                                    title="Back Left Full"
                                                    style={{ width: '50px', height: 'auto', cursor: 'pointer', border: '1px solid black' }}
                                                    onClick={() => openModal(item.design.backDesign.backLeftFull)}
                                                />
                                            )}
                                            {item.design.backDesign.backRightFull && (
                                                <img
                                                    src={item.design.backDesign.backRightFull}
                                                    alt="Back Right Full"
                                                    title="Back Right Full"
                                                    style={{ width: '50px', height: 'auto', cursor: 'pointer', border: '1px solid black' }}
                                                    onClick={() => openModal(item.design.backDesign.backRightFull)}
                                                />
                                            )}
                                            {item.design.backDesign.backBumArea && (
                                                <img
                                                    src={item.design.backDesign.backBumArea}
                                                    alt="Back Bum Area"
                                                    title="Back Bum Area"
                                                    style={{ width: '50px', height: 'auto', cursor: 'pointer', border: '1px solid black' }}
                                                    onClick={() => openModal(item.design.backDesign.backBumArea)}
                                                />
                                            )}
                                        </div>
                                    );
                                }

                                return '';
                            })();

                            return (
                                <tr key={`${order.id}-${index}`} style={index === 0 ? { borderTop: '2px solid #333' } : {}}>
                                    {index === 0 ? (
                                        <td rowSpan={order.order_items.length}>
                                            <input
                                                type="checkbox"
                                                checked={selectedOrders.includes(order.id)}
                                                onChange={() => handleCheckboxChange(order.id)}
                                                disabled={isBulkShipping}
                                                title={isBulkShipping ? "Bulk shipping in progress..." : "Select this order"}
                                            />
                                        </td>
                                    ) : null}

{index === 0 ? (
    <td rowSpan={order.order_items.length}>
        {order.id}
        {order.is_replacement === true && order.replacement_reason && (
            <div style={{ fontSize: '11px', color: '#e65100', marginTop: '4px', fontStyle: 'italic' }}>
                🔁 {order.replacement_reason}
            </div>
        )}
    </td>
) : null}

                                    {index === 0 ? (
                                        <td rowSpan={order.order_items.length}>
                                            <span style={{
                                                color: packagingSettings[order.brandName]?.enabled ? '#28a745' : 'inherit',
                                                fontWeight: packagingSettings[order.brandName]?.enabled ? 'bold' : 'normal'
                                            }}>
                                                {order.brandName}
                                            </span>
                                        </td>
                                    ) : null}

                                    <td>{productName || 'NA'}</td>
                                    <td>{unit || 'NA'}</td>
                                    {/* <td>{printMethod || 'NA'}</td> */}

                                    <td>{stylePrintMethod(frontPrintMethod)}</td>
                                    <td>{stylePrintMethod(backPrintMethod)}</td>

                                    <td>
                                        {(() => {
                                            const profile = item.design?.printProfile;
                                            if (!profile) return '';
                                            if (typeof profile === 'string') return profile;
                                            if (typeof profile === 'object') {
                                                const front = profile.front || '';
                                                const back = profile.back || '';
                                                return `F: ${front}, B: ${back}`;
                                            }
                                            return '';
                                        })()}
                                    </td>
                                    <td>{gsm || 'NA'}</td>

                                    {index === 0 ? (
                                        <td rowSpan={order.order_items.length}>{neckLabelImages}</td>
                                    ) : null}


                                    {index === 0 ? (
                                        <td rowSpan={order.order_items.length}>
                                            <span style={{
                                                color: packagingSettings[order.brandName]?.enabled ? '#28a745' : '#f44336',
                                                fontWeight: 'bold'
                                            }}>
                                                {packagingSettings[order.brandName]?.enabled ? 'Yes' : 'No'}
                                            </span>
                                        </td>
                                    ) : null}
                                    <td>{size || 'NA'}</td>
                                    <td>{printSize || 'NA'}</td>
                                    <td>
                                        {(() => {
                                            // Check if the item is in RTO, set cost to 0
                                            if (item.RTOinventory === true) {
                                                return `₹0`;
                                            }

                                            if (order.is_replacement === true) {
                                                return `₹0`;
                                            }

                                            if (item.design?.Printsizes) {
                                                const productName = item.design.productName;
                                                const printMethod = item.design.originalPrintMethod || item.design.printMethod;
                                                const printProfile = item.design.printProfile;

                                                // Helper function to get print method label for display - MOVED TO TOP
                                                const getPrintMethodLabel = (side) => {
                                                    let method = '';
                                                    if (typeof printMethod === 'object' && printMethod !== null) {
                                                        method = printMethod[side] || '';
                                                    } else if (typeof printMethod === 'string') {
                                                        method = printMethod;
                                                    }

                                                    // Check if it's DTF
                                                    if (method && (method === 'DTF' || method === 'DTF Epson' || method.includes('DTF'))) {
                                                        return 'DTF';
                                                    } else if (method && (method === 'DTG' || method === 'DTG Epson' || method.includes('DTG'))) {
                                                        return 'DTG';
                                                    }
                                                    return '';
                                                };

                                                // Check if it's Cotton Joggers with DTF
                                                const isCottonJoggersDTF = productName?.includes('Cotton Joggers') &&
                                                    ((typeof printMethod === 'string' && (printMethod === 'DTF' || printMethod === 'DTF Epson')) ||
                                                        (typeof printMethod === 'object' &&
                                                            ((printMethod.front === 'DTF' || printMethod.front === 'DTF Epson') ||
                                                                (printMethod.back === 'DTF' || printMethod.back === 'DTF Epson'))));

                                                let totalCost = 0;
                                                const breakdown = [];

                                                if (isCottonJoggersDTF) {
                                                    // Handle Cotton Joggers with multiple print areas
                                                    const Printsizes = item.design.Printsizes;

                                                    // Calculate cost for front prints
                                                    if (Printsizes.front) {
                                                        Object.keys(Printsizes.front).forEach(key => {
                                                            const print = Printsizes.front[key];
                                                            if (print && typeof print === 'object' && print.width && print.height) {
                                                                const cost = calculatePrintCost(print.width, print.height, productName, printMethod, 'front', printProfile);
                                                                totalCost += cost;
                                                                breakdown.push(`F-${key}(DTF): ₹${cost}`);
                                                            }
                                                        });
                                                    }

                                                    // Calculate cost for back prints
                                                    if (Printsizes.back) {
                                                        Object.keys(Printsizes.back).forEach(key => {
                                                            const print = Printsizes.back[key];
                                                            if (print && typeof print === 'object' && print.width && print.height) {
                                                                const cost = calculatePrintCost(print.width, print.height, productName, printMethod, 'back', printProfile);
                                                                totalCost += cost;
                                                                breakdown.push(`B-${key}(DTF): ₹${cost}`);
                                                            }
                                                        });
                                                    }

                                                    totalCost *= (item.units || 1);
                                                } else {
                                                    // Check if it's a zipper hoodie with front left/right
                                                    const isZipperHoodieDTF = productName?.includes('Hoodie') &&
                                                        frontPrintMethod === 'DTF' &&
                                                        (item.design.Printsizes.frontLeft || item.design.Printsizes.frontRight);

                                                    let frontCost = 0;

                                                    if (isZipperHoodieDTF) {
                                                        // Calculate front left cost
                                                        const frontLeftWidth = item.design.Printsizes.frontLeft?.width;
                                                        const frontLeftHeight = item.design.Printsizes.frontLeft?.height;
                                                        const frontLeftCost = frontLeftWidth && frontLeftHeight
                                                            ? calculatePrintCost(frontLeftWidth, frontLeftHeight, productName, printMethod, 'frontLeft', printProfile)
                                                            : 0;

                                                        // Calculate front right cost
                                                        const frontRightWidth = item.design.Printsizes.frontRight?.width;
                                                        const frontRightHeight = item.design.Printsizes.frontRight?.height;
                                                        const frontRightCost = frontRightWidth && frontRightHeight
                                                            ? calculatePrintCost(frontRightWidth, frontRightHeight, productName, printMethod, 'frontRight', printProfile)
                                                            : 0;

                                                        frontCost = frontLeftCost + frontRightCost;

                                                        if (frontLeftCost > 0) {
                                                            breakdown.push(`FL(DTF): ₹${frontLeftCost}`);
                                                        }
                                                        if (frontRightCost > 0) {
                                                            breakdown.push(`FR(DTF): ₹${frontRightCost}`);
                                                        }
                                                    } else {
                                                        // Regular front cost calculation
                                                        const frontWidth = item.design.Printsizes.front?.width;
                                                        const frontHeight = item.design.Printsizes.front?.height;
                                                        frontCost = frontWidth && frontHeight
                                                            ? calculatePrintCost(frontWidth, frontHeight, productName, printMethod, 'front', printProfile)
                                                            : 0;
                                                        if (frontCost > 0) {
                                                            const methodLabel = getPrintMethodLabel('front');
                                                            breakdown.push(`F${methodLabel ? `(${methodLabel})` : ''}: ₹${frontCost}`);
                                                        }
                                                    }
                                                    const backWidth = item.design.Printsizes.back?.width;
                                                    const backHeight = item.design.Printsizes.back?.height;
                                                    const backCost = backWidth && backHeight
                                                        ? calculatePrintCost(backWidth, backHeight, productName, printMethod, 'back', printProfile)
                                                        : 0;
                                                    const leftSleeveWidth = item.design.Printsizes.leftSleeve?.width;
                                                    const leftSleeveHeight = item.design.Printsizes.leftSleeve?.height;
                                                    const leftSleeveCost = leftSleeveWidth && leftSleeveHeight
                                                        ? calculatePrintCost(leftSleeveWidth, leftSleeveHeight, productName, printMethod, 'leftSleeve', printProfile)
                                                        : 0;

                                                    const rightSleeveWidth = item.design.Printsizes.rightSleeve?.width;
                                                    const rightSleeveHeight = item.design.Printsizes.rightSleeve?.height;
                                                    const rightSleeveCost = rightSleeveWidth && rightSleeveHeight
                                                        ? calculatePrintCost(rightSleeveWidth, rightSleeveHeight, productName, printMethod, 'rightSleeve', printProfile)
                                                        : 0;

                                                    const leftHoodWidth = item.design.Printsizes.leftHood?.width;
                                                    const leftHoodHeight = item.design.Printsizes.leftHood?.height;
                                                    const leftHoodCost = leftHoodWidth && leftHoodHeight
                                                        ? calculatePrintCost(leftHoodWidth, leftHoodHeight, productName, printMethod, 'leftHood', printProfile)
                                                        : 0;

                                                    const rightHoodWidth = item.design.Printsizes.rightHood?.width;
                                                    const rightHoodHeight = item.design.Printsizes.rightHood?.height;
                                                    const rightHoodCost = rightHoodWidth && rightHoodHeight
                                                        ? calculatePrintCost(rightHoodWidth, rightHoodHeight, productName, printMethod, 'rightHood', printProfile)
                                                        : 0;

                                                    // Calculate total cost
                                                    totalCost = (frontCost + backCost + leftSleeveCost + rightSleeveCost + leftHoodCost + rightHoodCost) * (item.units || 1);

        if (backCost > 0) {
          const methodLabel = getPrintMethodLabel('back');
          breakdown.push(`B${methodLabel ? `(${methodLabel})` : ''}: ₹${backCost}`);
        }
        if (leftSleeveCost > 0) {
          const methodLabel = getPrintMethodLabel('leftSleeve');
          breakdown.push(`LS${methodLabel ? `(${methodLabel})` : ''}: ₹${leftSleeveCost}`);
        }
        if (rightSleeveCost > 0) {
          const methodLabel = getPrintMethodLabel('rightSleeve');
          breakdown.push(`RS${methodLabel ? `(${methodLabel})` : ''}: ₹${rightSleeveCost}`);
        }
        if (leftHoodCost > 0) {
          const methodLabel = getPrintMethodLabel('leftHood');
          breakdown.push(`LH${methodLabel ? `(${methodLabel})` : ''}: ₹${leftHoodCost}`);
        }
        if (rightHoodCost > 0) {
          const methodLabel = getPrintMethodLabel('rightHood');
          breakdown.push(`RH${methodLabel ? `(${methodLabel})` : ''}: ₹${rightHoodCost}`);
        }
      }

      return (
        <div>
          <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>
            ₹{totalCost}
          </div>
          {breakdown.length > 0 && (
            <div style={{ fontSize: '11px', color: '#666' }}>
              ({breakdown.join(' + ')})
            </div>
          )}
        </div>
      );
    }
    
    return 'N/A';
  })()}
</td>
                        <td>{frontImage || 'NA'}</td>
                        <td>{backImage || 'NA'}</td>    
                        <td>{leftImage || ''}</td>
                        <td>{rightImage || ''}</td> 
                        <td>{leftHood || ''}</td>
                        <td>{rightHood || ''}</td>                          
                        <td>{item.RTOinventory ? "RTO in inventory" : frontDesign}</td>
                        <td>{item.RTOinventory ? "RTO in inventory" : backDesign}</td>
                        <td>{item.RTOinventory ? "RTO in inventory" : leftSleeveDesign}</td>
                        <td>{item.RTOinventory ? "RTO in inventory" : rightSleeveDesign}</td> 
                        <td>{item.RTOinventory ? "RTO in inventory" : leftHoodDesign}</td>
                        <td>{item.RTOinventory ? "RTO in inventory" : rightHoodDesign}</td> 
                        <td>{index === 0 ? (order.neckLabels ? "Yes" : "No") : ""}</td>
                        <td>{order.timestamp ? order.timestamp.toDate().toLocaleString() : 'N/A'}</td>
                        {index === 0 ? (
                        <td rowSpan={order.order_items.length}>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                                            <button 
    onClick={() => handleShipNow(order.id, order.brandName, order.phoneNumber, order.user, order.order_id)}
    disabled={orderState?.isLoading || isBulkShipping}
    style={{
        backgroundColor: orderState?.isLoading || isBulkShipping ? '#ccc' : 
                       orderState?.success ? '#4CAF50' : 
                       orderState?.error ? '#f44336' : '#2196F3',
        color: 'white',
        border: 'none',
        padding: '8px 12px',
        borderRadius: '4px',
        cursor: orderState?.isLoading || isBulkShipping ? 'not-allowed' : 'pointer',
        minWidth: '100px',
        transition: 'all 0.3s ease'
    }}
    title={isBulkShipping ? "Bulk shipping in progress..." : "Ship this order"}
>
    {isBulkShipping ? 'Bulk Shipping...' : getShippingButtonContent(order.id)}
</button>

                                                {/* Error message display */}
                                                {orderState?.error && (
                                                    <div style={{
                                                        fontSize: '12px',
                                                        color: '#f44336',
                                                        backgroundColor: '#ffebee',
                                                        padding: '4px 8px',
                                                        borderRadius: '4px',
                                                        maxWidth: '200px',
                                                        wordWrap: 'break-word'
                                                    }}>
                                                        <strong>Error:</strong> {orderState.error}
                                                        {orderState.details && (
                                                            <div style={{ marginTop: '4px', fontSize: '11px' }}>
                                                                <strong>Details:</strong> {JSON.stringify(orderState.details, null, 2)}
                                                            </div>
                                                        )}
                                                    </div>
                                                )}

                                                {/* Success message display */}
                                                {orderState?.success && orderState?.message && (
                                                    <div style={{
                                                        fontSize: '12px',
                                                        color: '#4CAF50',
                                                        backgroundColor: '#e8f5e8',
                                                        padding: '4px 8px',
                                                        borderRadius: '4px',
                                                        maxWidth: '200px'
                                                    }}>
                                                        {orderState.message}
                                                    </div>
                                                )}
                                            </div>
                                        </td>
                                    ) : null}
                                </tr>
                            );
                        });
                    })}
                </tbody>
            </table>

            {bulkResults && (
                <BulkResultsDisplay
                    results={bulkResults}
                    onClose={() => setBulkResults(null)}
                />
            )}


            {isBulkShipping && (
                <div style={{
                    position: 'fixed',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: '100%',
                    backgroundColor: 'rgba(0,0,0,0.7)',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    alignItems: 'center',
                    zIndex: 999,
                    color: 'white'
                }}>
                    <div style={{
                        backgroundColor: 'white',
                        color: 'black',
                        padding: '30px',
                        borderRadius: '8px',
                        textAlign: 'center',
                        minWidth: '300px'
                    }}>
                        <h3>Bulk Shipping in Progress</h3>
                        <p>Processing order {bulkProgress.current} of {bulkProgress.total}</p>
                        <div style={{
                            width: '100%',
                            height: '20px',
                            backgroundColor: '#f0f0f0',
                            borderRadius: '10px',
                            overflow: 'hidden',
                            marginTop: '10px'
                        }}>
                            <div style={{
                                width: `${(bulkProgress.current / bulkProgress.total) * 100}%`,
                                height: '100%',
                                backgroundColor: '#2196F3',
                                transition: 'width 0.3s ease'
                            }}></div>
                        </div>
                        <p style={{ marginTop: '10px', fontSize: '14px', color: '#666' }}>
                            Please wait, this may take several minutes...
                        </p>
                    </div>
                </div>
            )}
            {modalOpen && <ImageModal imageSrc={currentImage} onClose={closeModal} />}
        </div>
    );
};
export default ConfirmOrdersTable;